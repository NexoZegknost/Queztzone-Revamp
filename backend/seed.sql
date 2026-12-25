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

-- Câu đúng sai: ý thứ n đúng khi correct[n] là true.
create temp table sample_true_false (
  id uuid, level smallint, prompt text, statements text[], correct boolean[], explanation text
) on commit drop;

insert into sample_true_false values
('5a3b1c00-0000-4000-8000-000000000201', 3,
 $md$Cho hàm số $y = x^3 - 3x$.$md$,
 array['Đạo hàm của hàm số là $y'' = 3x^2 - 3$.',
       'Hàm số đồng biến trên khoảng $(-1; 1)$.',
       'Giá trị cực đại của hàm số là $2$.',
       'Phương trình $x^3 - 3x = 1$ có đúng ba nghiệm thực.'],
 '{true,false,true,true}',
 $md$$y' < 0$ khi $-1 < x < 1$ nên hàm số nghịch biến trên $(-1; 1)$. Bảng biến thiên:

| $x$ | $-1$ | $1$ |
|:---:|:---:|:---:|
| $y'$ | $0$ | $0$ |
| $y$ | $2$ (cực đại) | $-2$ (cực tiểu) |

Vì $-2 < 1 < 2$ nên phương trình $x^3 - 3x = 1$ có đúng ba nghiệm.$md$),
('5a3b1c00-0000-4000-8000-000000000202', 2,
 $md$Gieo một con xúc xắc cân đối một lần.$md$,
 array['Không gian mẫu có $6$ phần tử.',
       'Xác suất để số chấm là số chẵn bằng $\dfrac{1}{2}$.',
       'Xác suất để số chấm lớn hơn $4$ bằng $\dfrac{1}{2}$.',
       'Hai biến cố "số chấm là số chẵn" và "số chấm lớn hơn $4$" độc lập với nhau.'],
 '{true,true,false,true}',
 $md$Số chấm lớn hơn $4$ là $5$ hoặc $6$, nên xác suất bằng $\dfrac{1}{3}$. Chỉ có mặt $6$ thỏa cả hai biến cố, và $\dfrac{1}{6} = \dfrac{1}{2} \cdot \dfrac{1}{3}$ nên hai biến cố độc lập.$md$);

insert into public.questions (id, bank_id, level, type, prompt, content, status)
select s.id, '5a3b1c00-0000-4000-8000-000000000002', s.level, 'true_false', s.prompt,
       jsonb_build_object('fixedOrder', false, 'statements',
         (select jsonb_agg(jsonb_build_object('id', left(md5(s.id::text || o.text), 8), 'text', o.text) order by o.n)
          from unnest(s.statements) with ordinality as o (text, n))),
       'active'
from sample_true_false s
order by s.id
on conflict do nothing;

insert into public.question_keys (question_id, answer, explanation)
select s.id, jsonb_build_object('statements',
         (select jsonb_object_agg(left(md5(s.id::text || o.text), 8), s.correct[o.n])
          from unnest(s.statements) with ordinality as o (text, n))),
       s.explanation
from sample_true_false s
on conflict do nothing;

create temp table sample_numeric (
  id uuid, level smallint, prompt text, exact boolean, decimals integer, value text, explanation text
) on commit drop;

insert into sample_numeric values
('5a3b1c00-0000-4000-8000-000000000301', 1, $md$Tính $\log_2 16$.$md$, false, null, '4',
 $md$$2^4 = 16$ nên $\log_2 16 = 4$.$md$),
('5a3b1c00-0000-4000-8000-000000000302', 1, $md$Tìm $x$, biết $2x + 5 = 0$.$md$, false, null, '-2.5',
 $md$$x = -\dfrac{5}{2} = -2{,}5$.$md$),
('5a3b1c00-0000-4000-8000-000000000303', 2, $md$Tính $\sqrt{2}$.$md$, true, 3, '1.41421356',
 $md$$\sqrt{2} = 1{,}41421\ldots$, chữ số thứ tư sau dấu phẩy là $2$ nên làm tròn xuống $1{,}414$.$md$),
('5a3b1c00-0000-4000-8000-000000000304', 3,
 $md$Một đường tròn có chu vi $10$ cm. Bán kính của đường tròn bằng bao nhiêu xentimét? Lấy hai chữ số sau dấu phẩy.$md$,
 false, 2, '1.59154943',
 $md$$r = \dfrac{10}{2\pi} \approx 1{,}59$ cm.$md$);

insert into public.questions (id, bank_id, level, type, prompt, content, status)
select id, '5a3b1c00-0000-4000-8000-000000000002', level, 'numeric', prompt,
       jsonb_build_object('exact', exact, 'decimals', decimals), 'active'
from sample_numeric order by id
on conflict do nothing;

insert into public.question_keys (question_id, answer, explanation)
select id, jsonb_build_object('value', value), explanation from sample_numeric
on conflict do nothing;

insert into public.packages (id, bank_id, title) values
  ('5a3b1c00-0000-4000-8000-000000000004', '5a3b1c00-0000-4000-8000-000000000002', 'Gói mẫu'),
  ('5a3b1c00-0000-4000-8000-000000000007', '5a3b1c00-0000-4000-8000-000000000002', 'Gói mẫu ba dạng câu')
on conflict do nothing;

insert into public.package_parts (package_id, position, type, draw, group_size, draw_count, points) values
  ('5a3b1c00-0000-4000-8000-000000000004', 1, 'multiple_choice', 'random', null, 8, 1),
  ('5a3b1c00-0000-4000-8000-000000000004', 2, null, 'random', 3, 1, 1),
  ('5a3b1c00-0000-4000-8000-000000000007', 1, 'multiple_choice', 'random', null, 4, 0.25),
  ('5a3b1c00-0000-4000-8000-000000000007', 2, 'true_false', 'all', null, null, 1),
  ('5a3b1c00-0000-4000-8000-000000000007', 3, 'numeric', 'all', null, null, 0.5)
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

insert into public.exams (id, owner_id, package_id, title, code, access, description,
  shuffle_options, time_limit_minutes, true_false_scale) values
  ('5a3b1c00-0000-4000-8000-000000000008', '5a3b1c00-0000-4000-8000-000000000001',
   '5a3b1c00-0000-4000-8000-000000000007', 'Đề mẫu ba dạng câu', 'EX-MAUBAD234567', 'public',
   $md$Gồm 4 câu trắc nghiệm, 2 câu đúng sai tính theo đề THPT 2025 và 4 câu trả lời ngắn.$md$, true, 30, 'thpt_2025')
on conflict do nothing;

insert into public.exams (id, owner_id, package_id, title, code, mode, access, description,
  shuffle_questions, shuffle_options, display, questions_per_page) values
  ('5a3b1c00-0000-4000-8000-000000000009', '5a3b1c00-0000-4000-8000-000000000001',
   '5a3b1c00-0000-4000-8000-000000000004', 'Luyện tập mẫu', 'PR-MAULUYEN2345', 'practice', 'public',
   $md$Chốt câu nào thì biết đúng sai và lời giải của câu đó. Làm xong luyện lại được các câu sai.$md$, true, true, 'paged', 1)
on conflict do nothing;

insert into public.exams (id, owner_id, package_id, title, code, mode, access, description, allow_guests,
  shuffle_questions, shuffle_options, display, questions_per_page, question_seconds, max_attempts, total_points) values
  ('5a3b1c00-0000-4000-8000-00000000000a', '5a3b1c00-0000-4000-8000-000000000001',
   '5a3b1c00-0000-4000-8000-000000000007', 'Đấu trường mẫu', 'CT-MAUDAU234567', 'arena', 'public',
   $md$Mỗi câu 60 giây, trả lời càng nhanh càng nhiều điểm.$md$, false, true, true, 'paged', 1, 60, 1, 1000)
on conflict do nothing;
