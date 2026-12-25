package main

import (
	"fmt"
	"net/http"
	"net/mail"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

const maxInvitations = 200 // per exam

var (
	errTooManyInvitations = &apiError{409, "too_many_invitations", "Mỗi bài mời được tối đa 200 người."}
	errInvitationNotFound = &apiError{404, "invitation_not_found", "Không tìm thấy lời mời này."}
	errDeclined           = &apiError{409, "declined", "Người này đã từ chối nhận thư của bạn."}
)

type invitation struct {
	ID         string     `json:"id"`
	Email      string     `json:"email"`
	Status     string     `json:"status"`
	InvitedAt  *time.Time `json:"invitedAt"`
	RemindedAt *time.Time `json:"remindedAt"`
}

func (s *server) listInvitations(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	var list struct {
		Invitations []invitation `json:"invitations"`
		LeftToday   int          `json:"leftToday"`
	}
	ctx := r.Context()
	err = pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		id, err := lockExam(r, tx, owner.ID)
		if err != nil {
			return err
		}
		rows, _ := tx.Query(ctx, `
			select i.id::text, i.email,
			       case when `+hasSubmittedSQL+` then 'submitted' when `+declinedSQL+` then 'declined'
			            when i.invited_at is null then 'waiting' when i.reminded_at is null then 'invited' else 'reminded' end,
			       i.invited_at, i.reminded_at
			from public.invitations i join public.exams e on e.id = i.exam_id
			where i.exam_id = $1::uuid order by i.email`, id)
		if list.Invitations, err = pgx.CollectRows(rows, pgx.RowToStructByPos[invitation]); err != nil {
			return err
		}
		return tx.QueryRow(ctx, `select greatest(0, $2::int - count(*)) from public.sent_emails
			where user_id = $1::uuid and kind = 'invite' and sent_at > now() - interval '1 day'`,
			owner.ID, maxInvitesSent).Scan(&list.LeftToday)
	})
	return list, err
}

func (s *server) addInvitations(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	var body struct{ Emails []string }
	if err := readBody(r, &body); err != nil {
		return nil, err
	}
	if len(body.Emails) == 0 {
		return nil, errInvalidRequest
	}
	if len(body.Emails) > maxInvitations {
		return nil, errTooManyInvitations
	}
	for i, text := range body.Emails {
		email := strings.ToLower(strings.TrimSpace(text))
		if !validEmail(email) {
			return nil, &apiError{400, "invalid_email", fmt.Sprintf("Địa chỉ %q không hợp lệ.", text)}
		}
		body.Emails[i] = email
	}
	ctx := r.Context()
	var added int64
	err = pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		id, err := lockExam(r, tx, owner.ID)
		if err != nil {
			return err
		}
		tag, err := tx.Exec(ctx, `insert into public.invitations (exam_id, email)
			select $1::uuid, unnest($2::text[]) on conflict do nothing`, id, body.Emails)
		if err != nil {
			return err
		}
		added = tag.RowsAffected()
		var count int
		err = tx.QueryRow(ctx, `select count(*) from public.invitations where exam_id = $1::uuid`, id).Scan(&count)
		if err == nil && count > maxInvitations {
			return errTooManyInvitations
		}
		return err
	})
	return map[string]int64{"added": added}, err
}

func validEmail(email string) bool {
	address, err := mail.ParseAddress(email)
	if err != nil || address.Address != email || len(email) > 254 {
		return false
	}
	for _, c := range email {
		if c <= ' ' || c > '~' { // other characters need a mail server with SMTPUTF8
			return false
		}
	}
	_, domain, _ := strings.Cut(email, "@")
	return strings.Contains(domain, ".")
}

// withOwnInvitation locks an invitation to an exam of this Lecturer.
func (s *server) withOwnInvitation(r *http.Request, handle func(tx pgx.Tx, id string) error) error {
	owner, err := s.lecturer(r)
	if err != nil {
		return err
	}
	id := r.PathValue("invitation")
	if !uuidPattern.MatchString(id) {
		return errInvitationNotFound
	}
	return pgx.BeginFunc(r.Context(), s.db, func(tx pgx.Tx) error {
		var declined bool
		err := tx.QueryRow(r.Context(), `select i.declined_at is not null
			from public.invitations i join public.exams e on e.id = i.exam_id
			where i.id = $1::uuid and e.owner_id = $2::uuid for update of i`, id, owner.ID).Scan(&declined)
		if err == pgx.ErrNoRows {
			return errInvitationNotFound
		}
		if err != nil {
			return err
		}
		if declined { // deleting it would let the Lecturer invite this person again
			return errDeclined
		}
		return handle(tx, id)
	})
}

func (s *server) resendInvitation(_ http.ResponseWriter, r *http.Request) (any, error) {
	return struct{}{}, s.withOwnInvitation(r, func(tx pgx.Tx, id string) error {
		_, err := tx.Exec(r.Context(), `update public.invitations set invited_at = null where id = $1::uuid`, id)
		return err
	})
}

func (s *server) deleteInvitation(_ http.ResponseWriter, r *http.Request) (any, error) {
	return struct{}{}, s.withOwnInvitation(r, func(tx pgx.Tx, id string) error {
		_, err := tx.Exec(r.Context(), `delete from public.joinkeys
			where used_at is null and code = (select joinkey from public.invitations where id = $1::uuid)`, id)
		if err != nil {
			return err
		}
		_, err = tx.Exec(r.Context(), `delete from public.invitations where id = $1::uuid`, id)
		return err
	})
}

// declineInvitation needs no sign-in: only the invited person has the id.
func (s *server) declineInvitation(_ http.ResponseWriter, r *http.Request) (any, error) {
	id := r.PathValue("invitation")
	if !uuidPattern.MatchString(id) {
		return nil, errInvitationNotFound
	}
	tag, err := s.db.Exec(r.Context(), `update public.invitations set declined_at = coalesce(declined_at, now())
		where id = $1::uuid`, id)
	if err == nil && tag.RowsAffected() == 0 {
		err = errInvitationNotFound
	}
	return struct{}{}, err
}
