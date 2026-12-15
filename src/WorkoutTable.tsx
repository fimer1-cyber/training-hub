import { useEffect, useState, type ReactNode } from "react";
import { RotateCcw } from "lucide-react";
import { supabase } from "./lib/supabase";

type Sheet = {
  name: string;
  headers: string[];
  rows: string[][];
};

type WorkoutTableProps = {
  path: string;
  title: string;
  fallback: ReactNode;
};

async function loadSheets(path: string, signal: AbortSignal) {
  if (!supabase) throw new Error("Storage unavailable");

  const [{ data, error }, xlsx] = await Promise.all([
    supabase.storage.from("training-files").createSignedUrl(path, 300),
    import("@e965/xlsx"),
  ]);
  if (error || !data?.signedUrl) throw new Error("File unavailable");

  const response = await fetch(data.signedUrl, { signal });
  if (!response.ok) throw new Error("Download failed");
  const buffer = await response.arrayBuffer();
  const workbook = xlsx.read(buffer, { cellHTML: false, codepage: 65001 });
  const sheets: Sheet[] = [];

  for (const [index, name] of workbook.SheetNames.entries()) {
    if (workbook.Workbook?.Sheets?.[index]?.Hidden) continue;
    const sheet = workbook.Sheets[name];
    if (!sheet["!ref"]) continue;

    const range = xlsx.utils.decode_range(sheet["!ref"]);
    if (range.e.r - range.s.r >= 2000 || range.e.c - range.s.c >= 50) {
      throw new Error("Sheet too large for preview");
    }
    const cells = xlsx.utils.sheet_to_json<string[]>(sheet, {
      header: 1, raw: false, defval: "", blankrows: false,
    });
    const [headers, ...rows] = cells.map(row => row.map(value => String(value).trim()));
    if (headers && rows.length) sheets.push({ name, headers, rows });
  }

  if (!sheets.length) throw new Error("No workout rows");
  return sheets;
}

export default function WorkoutTable({ path, title, fallback }: WorkoutTableProps) {
  const [sheets, setSheets] = useState<Sheet[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setFailed(false);
    setSheets(null);
    loadSheets(path, signal).then(
      result => { if (!signal.aborted) setSheets(result); },
      () => { if (!signal.aborted) setFailed(true); },
    );
    return () => controller.abort();
  }, [path, attempt]);

  if (failed) {
    return <div className="preview-error">
      <p role="alert">Не удалось загрузить таблицу. Попробуй ещё раз или открой исходный файл.</p>
      <button className="back-button" onClick={() => setAttempt(n => n + 1)}>
        <RotateCcw size={16}/>Повторить
      </button>
      {fallback}
    </div>;
  }
  if (!sheets) return <div className="preview-loading" role="status">Загружаем упражнения…</div>;

  return <>{sheets.map(({ name, headers, rows }) => (
    <div key={name} className="workout-sheet">
      {sheets.length > 1 && <h4>{name}</h4>}
      <table className="workout-table" aria-label={title + " · " + name}>
        <thead>
          <tr>{headers.map((header, i) => <th key={i} scope="col">{header}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row, i) => <tr key={i}>
            <th scope="row">
              <span className="exercise-index" aria-hidden="true">{i + 1}</span>
              <span>{row[0]}</span>
            </th>
            {headers.slice(1).map((header, j) => <td key={j}>
              <span className="cell-label" aria-hidden="true">{header}</span>
              <span>{row[j + 1]}</span>
            </td>)}
          </tr>)}
        </tbody>
      </table>
    </div>
  ))}</>;
}
