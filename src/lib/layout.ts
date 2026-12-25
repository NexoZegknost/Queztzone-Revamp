/** Các số cột chia đều được n đáp án: hàng cuối đủ hoặc thiếu một ô, và không có đáp án nào nằm lẻ. */
export function columnChoices(n: number) {
  return Array.from({ length: n }, (_, i) => n - i).filter((columns) => {
    const last = n % columns;
    return last === 0 || (last === columns - 1 && last > 1);
  });
}

/** Lưới cho n đáp án. Hàng cuối thiếu một ô thì các ô của nó rộng ra cho thẳng mép phải. */
export function choiceGrid(n: number, columns: number) {
  const last = n % columns;
  return {
    tracks: last ? columns * last : columns,
    span: (index: number) => (!last ? 1 : index < n - last ? last : columns),
  };
}

type Placed = { groupId: string | null };

/** Mỗi trang là danh sách vị trí câu hỏi. */
export function splitPages(
  questions: Placed[],
  display: string,
  perPage: number | null | undefined,
) {
  const all = questions.map((_, i) => i);
  if (display === "paged") {
    const size = perPage || 1;
    return all.filter((i) => i % size === 0).map((i) => all.slice(i, i + size));
  }
  if (display === "grouped") {
    const pages: number[][] = [];
    for (const i of all) {
      const group = questions[i].groupId;
      if (group && i > 0 && questions[i - 1].groupId === group) pages.at(-1)!.push(i);
      else pages.push([i]);
    }
    return pages;
  }
  return [all];
}

/** Số hàng của phiếu trả lời: số câu làm tròn lên bội số của 10. */
export const sheetRows = (questions: number) => Math.ceil(questions / 10) * 10;

export function groupLabel(positions: number[]) {
  const first = positions[0] + 1;
  const last = positions.at(-1)! + 1;
  if (first === last) return `Dùng cho câu ${first}`;
  return `Dùng cho câu ${first} ${last - first === 1 ? "và" : "đến"} câu ${last}`;
}

/** Chữ cái theo thứ tự đang hiển thị, từ A đến J. */
export const letter = (index: number) => String.fromCharCode(65 + index);

/** Chữ của các ý trong câu đúng sai, từ a đến j. */
export const statementLetter = (index: number) => letter(index).toLowerCase();
