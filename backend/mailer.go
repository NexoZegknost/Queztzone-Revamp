package main

import (
	"bytes"
	"crypto/tls"
	"errors"
	"fmt"
	"io"
	"log"
	"mime"
	"mime/quotedprintable"
	"net"
	"net/mail"
	"net/smtp"
	"net/textproto"
	"strings"
	"time"
)

type sendFunc func(to mail.Address, subject, body string) error

// errRefused means that sending the same email again would fail again.
var errRefused = errors.New("the mail server refused this email")

// logMail stands in for the mail server while SMTP_HOST is not set.
func logMail(to mail.Address, subject, body string) error {
	log.Printf("email to %s: %s\n%s", to.Address, subject, body)
	return nil
}

type mailer struct {
	addr, user, password string
	tls                  *tls.Config // nil outside tests
	timeout              time.Duration
}

// send does not use smtp.SendMail, which has no time limit.
func (m mailer) send(to mail.Address, subject, body string) error {
	conn, err := tls.DialWithDialer(&net.Dialer{Timeout: m.timeout}, "tcp", m.addr, m.tls)
	if err != nil {
		return err
	}
	defer conn.Close()
	conn.SetDeadline(time.Now().Add(m.timeout))
	host, _, _ := net.SplitHostPort(m.addr)
	c, err := smtp.NewClient(conn, host)
	if err != nil {
		return err
	}
	if err := c.Auth(smtp.PlainAuth("", m.user, m.password, host)); err != nil {
		return err
	}
	if err := c.Mail(m.user); err != nil {
		return err
	}
	if err := c.Rcpt(to.Address); err != nil {
		return refused(err)
	}
	w, err := c.Data()
	if err != nil {
		return refused(err)
	}
	if _, err := w.Write(message(mail.Address{Name: "Queztzone", Address: m.user}, to, subject, body)); err != nil {
		return err
	}
	if err := w.Close(); err != nil {
		return refused(err)
	}
	c.Quit() // the email is accepted, so an error here must not send it again
	return nil
}

// refused marks permanent errors about one email. Gmail reports a used up daily quota as 5.4.5, which passes.
func refused(err error) error {
	var reply *textproto.Error
	if errors.As(err, &reply) && reply.Code >= 500 && !strings.HasPrefix(reply.Msg, "5.4.5") {
		return fmt.Errorf("%w: %v", errRefused, err)
	}
	return err
}

// message encodes the names and the subject, so that they cannot add headers.
func message(from, to mail.Address, subject, body string) []byte {
	var b bytes.Buffer
	fmt.Fprintf(&b, "From: %s\r\nTo: %s\r\nSubject: %s\r\nDate: %s\r\nMIME-Version: 1.0\r\n"+
		"Content-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n",
		from.String(), to.String(), mime.QEncoding.Encode("utf-8", subject), time.Now().Format(time.RFC1123Z))
	w := quotedprintable.NewWriter(&b)
	io.WriteString(w, body)
	w.Close()
	return b.Bytes()
}
