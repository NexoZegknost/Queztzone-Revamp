-- Thêm dạng điền chỗ trống, nối cặp, sắp xếp thứ tự và tự luận.
alter table public.questions drop constraint questions_type_check,
  add constraint questions_type_check check (type in
    ('multiple_choice', 'true_false', 'numeric', 'fill_blank', 'matching', 'ordering', 'essay'));
