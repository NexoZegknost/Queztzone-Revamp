package main

import (
	"context"
	"errors"
	"net/http/httptest"
	"strings"
	"testing"
)

type fakeDB struct{ err error }

func (f fakeDB) Ping(context.Context) error { return f.err }

func TestHealthz(t *testing.T) {
	for _, tc := range []struct {
		err  error
		code int
	}{
		{nil, 200},
		{errors.New("dial tcp: secret-host"), 503},
	} {
		w := httptest.NewRecorder()
		routes(fakeDB{tc.err}).ServeHTTP(w, httptest.NewRequest("GET", "/healthz", nil))
		if w.Code != tc.code {
			t.Errorf("err %v: got %d, want %d", tc.err, w.Code, tc.code)
		}
		if strings.Contains(w.Body.String(), "secret-host") {
			t.Error("response leaks the database error")
		}
	}
}
