package main

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"image/jpeg"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

const (
	maxImageBytes = 2 << 20
	maxImageSide  = 1600
	maxImageTotal = 200 << 20 // per Lecturer, because anyone can become one and the free storage is 1 GB
)

var (
	errInvalidImage  = &apiError{400, "invalid_image", "Ảnh phải là JPEG, tối đa 2 MB và 1600 px mỗi chiều."}
	errTooManyImages = &apiError{409, "too_many_images", "Bạn đã dùng hết 200 MB dành cho ảnh."}
)

// imageStore keeps pictures and sound in dir, or in the public bucket "images" of Supabase Storage when supabaseURL is set.
type imageStore struct {
	dir, supabaseURL, supabaseKey string
}

func (s imageStore) save(ctx context.Context, file, contentType string, data []byte) error {
	if s.supabaseURL == "" {
		file = filepath.Join(s.dir, file)
		if err := os.MkdirAll(filepath.Dir(file), 0o755); err != nil {
			return err
		}
		return os.WriteFile(file, data, 0o644)
	}
	ctx, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, "POST", s.supabaseURL+"/storage/v1/object/images/"+file, bytes.NewReader(data))
	if err != nil {
		return err
	}
	req.Header.Set("apikey", s.supabaseKey)
	req.Header.Set("Authorization", "Bearer "+s.supabaseKey)
	req.Header.Set("Content-Type", contentType)
	req.Header.Set("Cache-Control", "max-age=31536000")
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		reason, _ := io.ReadAll(io.LimitReader(res.Body, 500))
		return fmt.Errorf("supabase storage: %s: %s", res.Status, reason)
	}
	return nil
}

func (s imageStore) serve(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !uuidPattern.MatchString(id) {
		http.NotFound(w, r)
		return
	}
	if s.supabaseURL != "" {
		http.Redirect(w, r, s.supabaseURL+"/storage/v1/object/public/images/"+id+".jpg", http.StatusFound)
		return
	}
	w.Header().Set("X-Content-Type-Options", "nosniff")
	http.ServeFile(w, r, filepath.Join(s.dir, id+".jpg"))
}

// uploadImage takes the JPEG bytes as the request body. The browser has already resized the picture.
func (s *server) uploadImage(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	data, err := io.ReadAll(r.Body)
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		return nil, errInvalidImage
	}
	if err != nil {
		return nil, errInvalidRequest
	}
	config, err := jpeg.DecodeConfig(bytes.NewReader(data))
	if err != nil || config.Width > maxImageSide || config.Height > maxImageSide {
		return nil, errInvalidImage
	}
	id, err := s.storeFile(r.Context(), "images", owner.ID, data, ".jpg", "image/jpeg", maxImageTotal, errTooManyImages)
	if err != nil {
		return nil, err
	}
	return map[string]string{"path": "/images/" + id}, nil
}

// storeFile adds a row to the table and saves the file, or returns full when the Lecturer has no room left.
// Pictures are at the top of the bucket and sound in the folder "audio".
func (s *server) storeFile(ctx context.Context, table, ownerID string, data []byte, ext, contentType string, limit int, full error) (id string, err error) {
	// shortcut: parallel uploads can pass the limit together by a few, lock the user row if that costs too much.
	err = s.db.QueryRow(ctx, `insert into public.`+table+` (owner_id, byte_size)
		select $1::uuid, $2::int from public.`+table+` where owner_id = $1::uuid
		having coalesce(sum(byte_size), 0) + $2::int <= $3::bigint
		returning id::text`, ownerID, len(data), limit).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", full
	}
	if err != nil {
		return "", err
	}
	file := id + ext
	if table == "audio" {
		file = "audio/" + file
	}
	if err := s.images.save(ctx, file, contentType, data); err != nil {
		// The request may be cancelled already, but the row must still go.
		if _, err := s.db.Exec(context.WithoutCancel(ctx), `delete from public.`+table+` where id = $1::uuid`, id); err != nil {
			log.Printf("%s: %v", file, err)
		}
		return "", err
	}
	return id, nil
}

func newImageStore() imageStore {
	return imageStore{
		dir:         env("IMAGES_DIR", "images"),
		supabaseURL: strings.TrimRight(os.Getenv("SUPABASE_URL"), "/"),
		supabaseKey: os.Getenv("SUPABASE_SECRET_KEY"),
	}
}
