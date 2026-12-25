-- Email bắt đầu chạy từ đây: không báo điểm cho bài đã nộp trước đó và không tổng kết lại các ngày cũ.
update public.attempts set result_emailed_at = now() where submitted_at is not null and result_emailed_at is null;
update public.users set digest_sent_at = now();
