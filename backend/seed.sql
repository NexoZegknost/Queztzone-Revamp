-- Dữ liệu mẫu để chạy thử. Chạy lại nhiều lần không tạo thêm và không ghi đè.

insert into public.users (id, google_sub, email, name, role, email_notifications) values
  ('5a3b1c00-0000-4000-8000-000000000001', 'sample-lecturer', 'sample@example.com', 'Giáo viên mẫu', 'lecturer', false)
on conflict do nothing;

insert into public.banks (id, owner_id, title) values
  ('5a3b1c00-0000-4000-8000-000000000002', '5a3b1c00-0000-4000-8000-000000000001', 'Ngân hàng mẫu')
on conflict do nothing;

insert into public.images (id, owner_id, byte_size) values
  ('7d1f0a52-3c64-4b8e-9a17-2e5b8c90d341', '5a3b1c00-0000-4000-8000-000000000001', 9070)
on conflict do nothing;

insert into public.question_groups (id, bank_id, level, prompt) values
  ('5a3b1c00-0000-4000-8000-000000000003', '5a3b1c00-0000-4000-8000-000000000002', 2,
$md$Bảng dưới đây ghi số sách một lớp mượn ở thư viện trong bốn tháng.

| Tháng | 1 | 2 | 3 | 4 |
|:---|:---:|:---:|:---:|:---:|
| Số sách | 12 | 18 | 15 | 27 |$md$)
on conflict do nothing;

create temp table sample (
  id uuid, group_position integer, level smallint, prompt text, options text[], correct integer[], explanation text
) on commit drop;

insert into sample values
('5a3b1c00-0000-4000-8000-000000000101', null, 1,
 $md$Giá trị của $\sqrt{16} + \sqrt{9}$ là$md$,
 array['$5$', '$7$', '$12$', '$25$'], '{2}',
 $md$$\sqrt{16} + \sqrt{9} = 4 + 3 = 7$.$md$),
('5a3b1c00-0000-4000-8000-000000000102', null, 2,
 $md$Tập nghiệm của phương trình $x^2 - 5x + 6 = 0$ là$md$,
 array['$\{2; 3\}$', '$\{-2; -3\}$', '$\{1; 6\}$', '$\{-1; -6\}$'], '{1}',
 $md$$x^2 - 5x + 6 = (x - 2)(x - 3)$ nên $x = 2$ hoặc $x = 3$.$md$),
('5a3b1c00-0000-4000-8000-000000000103', null, 1,
 $md$Cho tam giác $ABC$ vuông tại $A$ như hình. Độ dài cạnh $BC$ là

![Tam giác ABC vuông tại A, AB bằng 3, AC bằng 4](/images/7d1f0a52-3c64-4b8e-9a17-2e5b8c90d341)$md$,
 array['$5$', '$6$', '$7$', '$\sqrt{7}$'], '{1}',
 $md$Theo định lý Pythagore:

$$
BC = \sqrt{AB^2 + AC^2} = \sqrt{9 + 16} = 5
$$$md$),
('5a3b1c00-0000-4000-8000-000000000104', null, 2,
 $md$Bảng giá trị sau là của hàm số nào?

| $x$ | $-1$ | $0$ | $1$ | $2$ |
|:---:|:---:|:---:|:---:|:---:|
| $y$ | $2$ | $0$ | $2$ | $8$ |$md$,
 array['$y = x^2$', '$y = 2x^2$', '$y = 2x$', '$y = x^2 + 1$'], '{2}',
 $md$Với $x = 2$ thì $y = 2 \cdot 2^2 = 8$, và các cột còn lại cũng khớp.$md$),
('5a3b1c00-0000-4000-8000-000000000105', null, 3,
 $md$Cho phản ứng $\ce{2H2 + O2 -> 2H2O}$. Đốt cháy hoàn toàn $2$ mol $\ce{H2}$ cần bao nhiêu mol $\ce{O2}$?$md$,
 array['$0{,}5$ mol', '$1$ mol', '$2$ mol', '$4$ mol'], '{2}',
 $md$Theo phương trình, $2$ mol $\ce{H2}$ phản ứng vừa đủ với $1$ mol $\ce{O2}$.$md$),
('5a3b1c00-0000-4000-8000-000000000106', null, 3,
 $md$Những số nào sau đây là số nguyên tố?$md$,
 array['$2$', '$9$', '$11$', '$15$', '$23$', '$27$'], '{1,3,5}',
 $md$$9 = 3^2$, $15 = 3 \cdot 5$ và $27 = 3^3$ không phải số nguyên tố.$md$),
('5a3b1c00-0000-4000-8000-000000000107', null, 4,
 $md$Tính $\displaystyle\int_0^1 2x \, dx$.$md$,
 array['$0$', '$\dfrac{1}{2}$', '$1$', '$2$'], '{3}',
 $md$$\displaystyle\int_0^1 2x \, dx = x^2 \Big|_0^1 = 1$.$md$),
('5a3b1c00-0000-4000-8000-000000000108', null, 2,
 $md$Nghiệm $(x; y)$ của hệ phương trình sau là

$$
\begin{cases} x + y = 5 \\ x - y = 1 \end{cases}
$$$md$,
 array['$(2; 3)$', '$(3; 2)$', '$(4; 1)$', '$(1; 4)$'], '{2}',
 $md$Cộng hai phương trình được $2x = 6$, nên $x = 3$ và $y = 2$.$md$),
('5a3b1c00-0000-4000-8000-000000000109', null, 1,
 $md$Nghiệm của phương trình $2x - 6 = 0$ là$md$,
 array['$x = -3$', '$x = 3$', '$x = 4$', '$x = 12$'], '{2}', ''),
('5a3b1c00-0000-4000-8000-000000000110', 1, 1,
 $md$Cả bốn tháng lớp mượn bao nhiêu quyển sách?$md$,
 array['$62$', '$72$', '$75$', '$82$'], '{2}',
 $md$$12 + 18 + 15 + 27 = 72$.$md$),
('5a3b1c00-0000-4000-8000-000000000111', 2, 2,
 $md$Trung bình mỗi tháng lớp mượn bao nhiêu quyển?$md$,
 array['$16$', '$18$', '$20$', '$24$'], '{2}',
 $md$$72 : 4 = 18$.$md$),
('5a3b1c00-0000-4000-8000-000000000112', 3, 3,
 $md$Số sách mượn trong tháng 4 tăng bao nhiêu phần trăm so với tháng 3?$md$,
 array['$12\%$', '$44\%$', '$80\%$', '$180\%$'], '{3}',
 $md$$\dfrac{27 - 15}{15} = 0{,}8 = 80\%$.$md$);

-- id của phương án phải trông ngẫu nhiên, nhưng cố định để chạy lại được.
insert into public.questions (id, bank_id, group_id, group_position, level, type, prompt, content, status)
select s.id, '5a3b1c00-0000-4000-8000-000000000002',
       case when s.group_position is not null then '5a3b1c00-0000-4000-8000-000000000003'::uuid end,
       s.group_position, s.level, 'multiple_choice', s.prompt,
       jsonb_build_object('multiple', cardinality(s.correct) > 1, 'fixedOrder', false, 'options',
         (select jsonb_agg(jsonb_build_object('id', left(md5(s.id::text || o.text), 8), 'text', o.text) order by o.n)
          from unnest(s.options) with ordinality as o (text, n))),
       'active'
from sample s
order by s.id
on conflict do nothing;

insert into public.question_keys (question_id, answer, explanation)
select s.id, jsonb_build_object('correct',
         (select jsonb_agg(left(md5(s.id::text || s.options[c]), 8)) from unnest(s.correct) as c)),
       s.explanation
from sample s
on conflict do nothing;

insert into public.packages (id, bank_id, title) values
  ('5a3b1c00-0000-4000-8000-000000000004', '5a3b1c00-0000-4000-8000-000000000002', 'Gói mẫu')
on conflict do nothing;

insert into public.package_parts (package_id, position, draw, group_size, draw_count, points) values
  ('5a3b1c00-0000-4000-8000-000000000004', 1, 'random', null, 8, 1),
  ('5a3b1c00-0000-4000-8000-000000000004', 2, 'random', 3, 1, 1)
on conflict do nothing;

insert into public.exams (id, owner_id, package_id, title, code, access, description, rules,
  shuffle_questions, shuffle_options, time_limit_minutes) values
  ('5a3b1c00-0000-4000-8000-000000000005', '5a3b1c00-0000-4000-8000-000000000001',
   '5a3b1c00-0000-4000-8000-000000000004', 'Bài kiểm tra mẫu', 'EX-MAUTHU234567', 'public',
   $md$Bài mẫu gồm công thức, bảng, hình và một nhóm câu hỏi chung đề. Mỗi lượt làm bốc 11 trong 12 câu.$md$,
   $md$Được dùng máy tính cầm tay.$md$, true, true, 45)
on conflict do nothing;

insert into public.exams (id, owner_id, package_id, title, code, access, safekey, description,
  shuffle_questions, shuffle_options, time_limit_minutes, display, show_answers, penalize_wrong) values
  ('5a3b1c00-0000-4000-8000-000000000006', '5a3b1c00-0000-4000-8000-000000000001',
   '5a3b1c00-0000-4000-8000-000000000004', 'Bài mẫu kiểu đề giấy', 'EX-MAUGAY234567', 'restricted', '1234',
   $md$Đề giấy kèm phiếu trả lời, có trừ điểm câu sai.$md$, true, true, 30, 'paper', 'never', true)
on conflict do nothing;
