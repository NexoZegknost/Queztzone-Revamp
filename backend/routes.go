package main

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

type server struct {
	db            *pgxpool.Pool
	google        *googleAuth // nil: sign-in is not configured
	secureCookies bool
	images        imageStore
	ai            *aiClient // nil: AI is not configured
	appURL        string
	send          sendFunc // nil: there is no mail server
	cronSecret    string   // empty: nothing may start the email job
	live          livePhases
}

func routes(db *pgxpool.Pool, appURL string, images imageStore, google *googleAuth, ai *aiClient,
	send sendFunc, cronSecret string) (http.Handler, error) {
	s := &server{db: db, google: google, secureCookies: strings.HasPrefix(appURL, "https://"), images: images,
		appURL: appURL, send: send, cronSecret: cronSecret, ai: ai}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", healthz(db))
	mux.HandleFunc("GET /images/{id}", images.serve)
	mux.HandleFunc("GET /audio/{file}", images.serveAudio)
	mux.HandleFunc("GET /auth/google", s.startSignIn)
	mux.HandleFunc("GET /auth/google/callback", s.finishSignIn)
	mux.HandleFunc("POST /auth/logout", api(s.signOut))
	mux.HandleFunc("POST /api/register", api(s.register))
	mux.HandleFunc("POST /api/login", api(s.login))
	mux.HandleFunc("POST /api/password/forgot", api(s.forgotPassword))
	mux.HandleFunc("POST /api/password/reset", api(s.resetPassword))
	mux.HandleFunc("POST /api/email/confirm", api(s.confirmEmail))
	mux.HandleFunc("GET /api/me", api(s.getMe))
	mux.HandleFunc("PUT /api/me", api(s.updateMe))
	mux.HandleFunc("PUT /api/me/password", api(s.changePassword))
	mux.HandleFunc("POST /api/me/email", api(s.resendConfirmation))
	mux.HandleFunc("PUT /api/me/notifications", api(s.setNotifications))
	mux.HandleFunc("GET /api/exams", api(s.listExams))
	mux.HandleFunc("GET /api/exams/{code}", api(s.getExam))
	mux.HandleFunc("POST /api/codes", api(s.enterCode))
	mux.HandleFunc("POST /api/exams/{code}/attempts", api(s.startAttempt))
	mux.HandleFunc("POST /api/exams/{code}/attempt/open", api(s.openAttempt))
	mux.HandleFunc("PUT /api/exams/{code}/attempt", api(s.saveAttempt))
	mux.HandleFunc("POST /api/exams/{code}/attempt/submit", api(s.submitAttempt))
	mux.HandleFunc("GET /api/exams/{code}/attempt/result", api(s.getResult))
	mux.HandleFunc("POST /api/exams/{code}/attempt/lock", api(s.lockAnswer))
	mux.HandleFunc("POST /api/exams/{code}/attempt/next", api(s.nextQuestion))
	mux.HandleFunc("POST /api/exams/{code}/attempt/retry", api(s.retryAttempt))
	mux.HandleFunc("GET /api/exams/{code}/leaderboard", api(s.getLeaderboard))
	mux.HandleFunc("GET /api/exams/{code}/live", api(s.getLive))
	mux.HandleFunc("POST /api/exams/{code}/live/answer", api(s.answerLive))
	mux.HandleFunc("POST /api/exams/{code}/attempt/feedback", api(s.sendFeedback))
	mux.HandleFunc("GET /api/attempts", api(s.listPastAttempts))
	mux.HandleFunc("GET /api/attempts/{attempt}/result", api(s.getResult))
	mux.HandleFunc("POST /api/attempts/{attempt}/feedback", api(s.sendFeedback))

	mux.HandleFunc("GET /api/banks", api(s.listBanks))
	mux.HandleFunc("POST /api/banks", api(s.createBank))
	mux.HandleFunc("PUT /api/banks/{bank}", api(s.updateBank))
	mux.HandleFunc("POST /api/banks/{bank}/chapters", api(s.createChapter))
	mux.HandleFunc("GET /api/banks/{bank}/questions", api(s.listQuestions))
	mux.HandleFunc("POST /api/banks/{bank}/questions", api(s.createQuestion))
	mux.HandleFunc("PATCH /api/banks/{bank}/questions", api(s.updateQuestions))
	mux.HandleFunc("POST /api/banks/{bank}/import", api(s.importQuestions))
	mux.HandleFunc("POST /api/banks/{bank}/copy", api(s.copyQuestions))
	mux.HandleFunc("GET /api/banks/{bank}/shares", api(s.listShares))
	mux.HandleFunc("POST /api/banks/{bank}/shares", api(s.shareBank))
	mux.HandleFunc("DELETE /api/banks/{bank}/shares/{person}", api(s.unshareBank))
	mux.HandleFunc("GET /api/questions/{number}", api(s.getQuestion))
	mux.HandleFunc("PUT /api/questions/{number}", api(s.updateQuestion))
	mux.HandleFunc("DELETE /api/questions/{number}", api(s.deleteQuestion))
	mux.HandleFunc("POST /api/images", api(s.uploadImage))
	mux.HandleFunc("POST /api/audio", api(s.uploadAudio))

	mux.HandleFunc("GET /api/ai", api(s.getAI))
	mux.HandleFunc("POST /api/ai/explanation", api(s.suggestExplanation))
	mux.HandleFunc("POST /api/ai/similar", api(s.suggestSimilar))

	mux.HandleFunc("POST /api/banks/{bank}/packages/try", api(s.tryParts))
	mux.HandleFunc("POST /api/banks/{bank}/packages", api(s.createPackage))
	mux.HandleFunc("GET /api/packages", api(s.listPackages))
	mux.HandleFunc("GET /api/packages/{package}", api(s.getPackage))
	mux.HandleFunc("PUT /api/packages/{package}", api(s.updatePackage))
	mux.HandleFunc("DELETE /api/packages/{package}", api(s.deletePackage))
	mux.HandleFunc("GET /api/packages/{package}/questions", api(s.getPackageQuestions))
	mux.HandleFunc("GET /api/manage/exams", api(s.listOwnExams))
	mux.HandleFunc("POST /api/manage/exams", api(s.createExam))
	mux.HandleFunc("GET /api/manage/exams/{exam}", api(s.getOwnExam))
	mux.HandleFunc("PUT /api/manage/exams/{exam}", api(s.updateExam))
	mux.HandleFunc("DELETE /api/manage/exams/{exam}", api(s.deleteExam))
	mux.HandleFunc("GET /api/manage/exams/{exam}/prints", api(s.listPrints))
	mux.HandleFunc("POST /api/manage/exams/{exam}/prints", api(s.createPrint))
	mux.HandleFunc("GET /api/manage/prints/{print}", api(s.getPrint))
	mux.HandleFunc("DELETE /api/manage/prints/{print}", api(s.deletePrint))
	mux.HandleFunc("GET /api/manage/exams/{exam}/attempts", api(s.listAttempts))
	mux.HandleFunc("GET /api/manage/exams/{exam}/statistics", api(s.getStatistics))
	mux.HandleFunc("GET /api/manage/attempts/{attempt}/result", api(s.getLearnerResult))
	mux.HandleFunc("GET /api/me/progress", api(s.getProgress))
	mux.HandleFunc("GET /api/me/study", api(s.getStudy))
	mux.HandleFunc("GET /api/me/review", api(s.getReview))
	mux.HandleFunc("POST /api/me/review/{number}", api(s.answerReview))
	mux.HandleFunc("GET /api/manage/exams/{exam}/feedback", api(s.listFeedback))
	mux.HandleFunc("GET /api/manage/exams/{exam}/essays", api(s.listEssays))
	mux.HandleFunc("PUT /api/manage/attempts/{attempt}/essays/{position}", api(s.gradeEssay))
	mux.HandleFunc("PUT /api/manage/feedback/{feedback}", api(s.markFeedback))
	mux.HandleFunc("GET /api/manage/exams/{exam}/joinkeys", api(s.listJoinkeys))
	mux.HandleFunc("POST /api/manage/exams/{exam}/joinkeys", api(s.createJoinkeys))
	mux.HandleFunc("POST /api/manage/attempts/{attempt}/extra-time", api(s.addExtraTime))
	mux.HandleFunc("DELETE /api/manage/attempts/{attempt}", api(s.deleteAttempt))

	mux.HandleFunc("GET /api/manage/exams/{exam}/live", api(s.getRoom))
	mux.HandleFunc("POST /api/manage/exams/{exam}/live", api(s.openRoom))
	mux.HandleFunc("POST /api/manage/exams/{exam}/live/next", api(s.nextLive))
	mux.HandleFunc("POST /api/manage/exams/{exam}/live/close", api(s.closeLive))
	mux.HandleFunc("POST /api/manage/exams/{exam}/live/end", api(s.endLive))

	mux.HandleFunc("GET /api/manage/exams/{exam}/invitations", api(s.listInvitations))
	mux.HandleFunc("POST /api/manage/exams/{exam}/invitations", api(s.addInvitations))
	mux.HandleFunc("POST /api/manage/invitations/{invitation}/resend", api(s.resendInvitation))
	mux.HandleFunc("DELETE /api/manage/invitations/{invitation}", api(s.deleteInvitation))
	mux.HandleFunc("POST /api/invitations/{invitation}/decline", api(s.declineInvitation))
	mux.HandleFunc("POST /api/jobs/emails", api(s.sendEmails))

	mux.HandleFunc("GET /api/classes", api(s.listClasses))
	mux.HandleFunc("POST /api/classes", api(s.joinClass))
	mux.HandleFunc("GET /api/classes/{class}", api(s.getClass))
	mux.HandleFunc("DELETE /api/classes/{class}", api(s.leaveClass))
	mux.HandleFunc("GET /api/manage/classes", api(s.listOwnClasses))
	mux.HandleFunc("POST /api/manage/classes", api(s.createClass))
	mux.HandleFunc("GET /api/manage/classes/{class}", api(s.getOwnClass))
	mux.HandleFunc("PUT /api/manage/classes/{class}", api(s.updateClass))
	mux.HandleFunc("DELETE /api/manage/classes/{class}", api(s.deleteClass))
	mux.HandleFunc("POST /api/manage/classes/{class}/exams", api(s.assignExams))
	mux.HandleFunc("DELETE /api/manage/classes/{class}/exams/{exam}", api(s.unassignExam))
	mux.HandleFunc("DELETE /api/manage/classes/{class}/members/{member}", api(s.removeMember))

	mux.HandleFunc("GET /api/admin/users", api(s.listUsers))
	mux.HandleFunc("PUT /api/admin/users/{user}/lecturer", api(s.setLecturer))
	mux.HandleFunc("GET /api/admin/exams", api(s.listReviewedExams))
	mux.HandleFunc("GET /api/admin/exams/{exam}", api(s.reviewExam))
	mux.HandleFunc("PUT /api/admin/exams/{exam}", api(s.hideExam))

	csrf := http.NewCrossOriginProtection()
	if err := csrf.AddTrustedOrigin(appURL); err != nil {
		return nil, err
	}
	return csrf.Handler(mux), nil
}

// apiError is an error the browser may see. The codes are listed in docs/api.md.
type apiError struct {
	status  int
	Code    string `json:"error"`
	Message string `json:"message"`
}

func (e *apiError) Error() string { return e.Code }

var (
	errInvalidRequest = &apiError{400, "invalid_request", "Dữ liệu gửi lên không hợp lệ."}
	errInvalidName    = &apiError{400, "invalid_name", "Hãy nhập họ tên, tối đa 100 ký tự."}
	errNotSignedIn    = &apiError{401, "not_signed_in", "Bạn chưa đăng nhập."}
	errNoAttempt      = &apiError{401, "no_attempt", "Trình duyệt này chưa có lượt làm nào của bài."}
	errSignIn         = &apiError{403, "sign_in_required", "Bài này yêu cầu đăng nhập."}
	errLecturerOnly   = &apiError{403, "lecturer_only", "Chỉ Lecturer dùng được phần này."}
	errWrongSafekey   = &apiError{403, "wrong_safekey", "Mã khóa của đề không đúng."}
	errWrongJoinkey   = &apiError{403, "wrong_joinkey", "Mã làm bài không đúng."}
	errNotFound       = &apiError{404, "not_found", "Không tìm thấy bài với mã này. Kiểm tra lại mã giáo viên đã gửi."}
	errNotOpen        = &apiError{409, "not_open", "Bài chưa đến giờ mở."}
	errClosed         = &apiError{409, "closed", "Bài đã đóng."}
	errJoinkeyUsed    = &apiError{409, "joinkey_used", "Mã làm bài này đã được dùng."}
	errAttemptsUsed   = &apiError{409, "attempts_used", "Bạn đã dùng hết số lần làm của bài này."}
	errNoNewQuestions = &apiError{409, "no_new_questions", "Bài không còn đủ câu hỏi mới cho lượt làm này."}
	errNotReady       = &apiError{409, "not_ready", "Bài chưa có đủ câu hỏi. Hãy báo cho giáo viên."}
	errOtherDevice    = &apiError{409, "other_device", "Bài đang được làm ở nơi khác."}
	errSubmitted      = &apiError{409, "submitted", "Bài đã được nộp."}
	errNotSubmitted   = &apiError{409, "not_submitted", "Bài chưa được nộp."}
	errTooManyTries   = &apiError{429, "too_many_tries", "Nhập sai mã quá nhiều lần. Hãy thử lại sau 10 phút."}
	errTooManyStarts  = &apiError{429, "too_many_starts", "Mạng này đã bắt đầu quá nhiều lượt làm trong 24 giờ qua. Hãy đổi mạng hoặc thử lại sau."}
	errInternal       = &apiError{500, "internal", "Có lỗi ở máy chủ. Hãy thử lại."}
)

// api runs a handler that returns the response body or an error.
func api(handle func(http.ResponseWriter, *http.Request) (any, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		limit := int64(256 << 10)
		switch r.Pattern {
		case "POST /api/images":
			limit = maxImageBytes
		case "PUT /api/exams/{code}/attempt", "POST /api/exams/{code}/attempt/submit":
			limit = 1 << 20 // essays
		case "POST /api/audio":
			limit = maxAudioBytes
		case "POST /api/banks/{bank}/import":
			limit = maxImportBytes
		}
		r.Body = http.MaxBytesReader(w, r.Body, limit)
		status := http.StatusOK
		body, err := handle(w, r)
		if err != nil {
			var shown *apiError
			if !errors.As(err, &shown) {
				log.Printf("%s: %v", r.Pattern, err)
				shown = errInternal
			}
			status, body = shown.status, shown
		} else if r.Pattern == "POST /api/exams/{code}/attempts" {
			status = http.StatusCreated
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		w.WriteHeader(status)
		if err := json.NewEncoder(w).Encode(body); err != nil {
			log.Printf("%s: %v", r.Pattern, err)
		}
	}
}

func readBody(r *http.Request, body any) error {
	if json.NewDecoder(r.Body).Decode(body) != nil {
		return errInvalidRequest
	}
	return nil
}

// begin runs handle in a transaction, and once more if Postgres ended it to break a deadlock:
// drawing questions and editing several of them lock the same rows in a different order.
func (s *server) begin(ctx context.Context, handle func(pgx.Tx) error) error {
	err := pgx.BeginFunc(ctx, s.db, handle)
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "40P01" {
		err = pgx.BeginFunc(ctx, s.db, handle)
	}
	return err
}

type pinger interface {
	Ping(context.Context) error
}

func healthz(db pinger) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
		defer cancel()
		if err := db.Ping(ctx); err != nil {
			log.Printf("healthz: %v", err)
			http.Error(w, "database unavailable", http.StatusServiceUnavailable)
			return
		}
		w.Write([]byte("ok\n"))
	}
}

var uuidPattern = regexp.MustCompile(`^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$`)
