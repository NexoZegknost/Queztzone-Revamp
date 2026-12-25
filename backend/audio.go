package main

import (
	"bytes"
	"errors"
	"io"
	"net/http"
	"path"
	"path/filepath"
	"strings"
)

const (
	maxAudioBytes = 4 << 20   // Vercel refuses a request over 4.5 MB
	maxAudioTotal = 100 << 20 // per Lecturer, see maxImageTotal
)

var (
	errInvalidAudio = &apiError{400, "invalid_audio", "File nghe phải là MP3 hoặc M4A, tối đa 4 MB."}
	errTooMuchAudio = &apiError{409, "too_much_audio", "Bạn đã dùng hết 100 MB dành cho file nghe."}

	audioTypes = map[string]string{".mp3": "audio/mpeg", ".m4a": "audio/mp4"}
)

// audioExt tells the format by the first bytes, because the browser's word for it cannot be trusted.
func audioExt(data []byte) string {
	if len(data) < 12 {
		return ""
	}
	// An MPEG frame starts with 11 set bits, and layer 0 would be raw AAC.
	if bytes.HasPrefix(data, []byte("ID3")) || data[0] == 0xFF && data[1]&0xE0 == 0xE0 && data[1]&0x06 != 0 {
		return ".mp3"
	}
	if string(data[4:8]) == "ftyp" {
		for _, brand := range []string{"M4A", "M4B", "mp4", "iso", "dash", "3gp"} {
			if strings.HasPrefix(string(data[8:12]), brand) {
				return ".m4a"
			}
		}
	}
	return ""
}

// uploadAudio takes the bytes of the file as the request body.
func (s *server) uploadAudio(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	data, err := io.ReadAll(r.Body)
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		return nil, errInvalidAudio
	}
	if err != nil {
		return nil, errInvalidRequest
	}
	ext := audioExt(data)
	if ext == "" {
		return nil, errInvalidAudio
	}
	id, err := s.storeFile(r.Context(), "audio", owner.ID, data, ext, audioTypes[ext], maxAudioTotal, errTooMuchAudio)
	if err != nil {
		return nil, err
	}
	return map[string]string{"path": "/audio/" + id + ext}, nil
}

func (s imageStore) serveAudio(w http.ResponseWriter, r *http.Request) {
	file := r.PathValue("file")
	ext := path.Ext(file)
	if audioTypes[ext] == "" || !uuidPattern.MatchString(strings.TrimSuffix(file, ext)) {
		http.NotFound(w, r)
		return
	}
	if s.supabaseURL != "" {
		http.Redirect(w, r, s.supabaseURL+"/storage/v1/object/public/images/audio/"+file, http.StatusFound)
		return
	}
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Type", audioTypes[ext])
	http.ServeFile(w, r, filepath.Join(s.dir, "audio", file))
}
