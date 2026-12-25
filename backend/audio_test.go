package main

import (
	"net/http"
	"strings"
	"testing"
)

func TestAudioExt(t *testing.T) {
	const rest = "\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00"
	for data, want := range map[string]string{
		"ID3\x04" + rest:                  ".mp3",
		"\xff\xfb\x90\x00" + rest:         ".mp3",
		"\x00\x00\x00\x20ftypM4A " + rest: ".m4a",
		"\x00\x00\x00\x20ftypisom" + rest: ".m4a",
		"\x00\x00\x00\x20ftypheic" + rest: "", // a picture
		"\xff\xf1\x50\x80" + rest:         "", // raw AAC
		"\xff\xd8\xff\xe0" + rest:         "", // JPEG
		"RIFF\x00\x00\x00\x00WAVE" + rest: "",
		"<html><script>" + rest:           "",
		"ID3":                             "",
	} {
		if got := audioExt([]byte(data)); got != want {
			t.Errorf("%q: %q, want %q", data, got, want)
		}
	}
}

func TestUploadAudio(t *testing.T) {
	a := newApp(t)
	b := a.browser()
	id := b.signIn("lecturer")
	sound := "ID3" + strings.Repeat("a", 1000)
	b.fail("POST", "/api/audio", "<svg></svg>  ", errInvalidAudio)
	b.fail("POST", "/api/audio", "ID3"+strings.Repeat("a", maxAudioBytes), errInvalidAudio)
	var uploaded struct{ Path string }
	b.call("POST", "/api/audio", sound, 200, &uploaded)
	if !strings.HasSuffix(uploaded.Path, ".mp3") {
		t.Errorf("path %q", uploaded.Path)
	}
	if got := b.call("GET", uploaded.Path, "", 200, nil); got != sound {
		t.Error("the stored sound is different")
	}
	for _, path := range []string{strings.TrimSuffix(uploaded.Path, ".mp3"), "/audio/x.mp3", "/audio/..%2f..%2fx.mp3"} {
		b.call("GET", path, "", http.StatusNotFound, nil)
	}
	a.exec(`insert into public.audio (owner_id, byte_size) select $1::uuid, 4 << 20 from generate_series(1, 24)`, id)
	a.exec(`insert into public.audio (owner_id, byte_size) values ($1::uuid, $2::int)`, id, 4<<20-2*len(sound)+1)
	b.fail("POST", "/api/audio", sound, errTooMuchAudio)
}
