import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";

/** Ô lọc và ô tìm trên đầu mỗi danh sách. children nhận phần truy vấn gửi lên server. */
export function Filtered<T extends string>({
  filters,
  hint,
  children,
}: {
  filters: Record<T, string>;
  hint: string;
  children: (show: T, query: string) => ReactNode;
}) {
  const [show, setShow] = useState(Object.keys(filters)[0] as T);
  const [search, setSearch] = useState("");
  return (
    <>
      <form
        role="search"
        className="mb-4 flex flex-wrap gap-2.5"
        onSubmit={(event) => {
          event.preventDefault();
          setSearch(String(new FormData(event.currentTarget).get("q")));
        }}
      >
        <NativeSelect
          aria-label="Lọc danh sách"
          value={show}
          onChange={(e) => setShow(e.target.value as T)}
          className="flex-[1_1_180px] sm:max-w-60"
        >
          {Object.entries<string>(filters).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </NativeSelect>
        <Input type="search" name="q" aria-label={hint} placeholder={hint} className="h-11 flex-[2_1_220px]" />
        <Button type="submit" variant="secondary">
          Tìm
        </Button>
      </form>
      {children(show, `?show=${show}&q=${encodeURIComponent(search)}`)}
    </>
  );
}

export const Failure = ({ children }: { children: string }) =>
  children && (
    <p role="alert" className="mb-3 rounded-[14px] bg-destructive-muted px-4 py-3 font-medium text-destructive">
      {children}
    </p>
  );
