import { useCallback, useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Database,
  Plus,
  Search,
  ChartNoAxesColumn,
  ArrowLeft,
  ArrowRight,
  RefreshCw,
  X,
  Box,
  Trash2,
} from "lucide-react";
import { Space, type Item } from "./Space";
import "./style.css";

type Page = { dimensions: number; total: number; slots: number; items: Item[] };
type Data = { title: string; tag: string; vector: number[] };
type Hit = { id: number; score: number };
async function api<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const res = await fetch("/api" + path, {
    method,
    headers: { "X-Ket-Studio": "1", "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(32000),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || data === null)
    throw Error(data?.error || "Cannot reach Ket. Check the local server.");
  return data;
}
function App() {
  const [names, setNames] = useState<string[]>([]),
    [name, setName] = useState(""),
    [page, setPage] = useState<Page>();
  const [offset, setOffset] = useState(0),
    [online, setOnline] = useState(false),
    [busy, setBusy] = useState(false);
  const [error, setError] = useState(""),
    [modal, setModal] = useState(""),
    [id, setId] = useState<number>();
  const [record, setRecord] = useState<Data>(),
    [hits, setHits] = useState<Hit[]>(),
    [bench, setBench] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const path = "/collections/" + name;
  const run = useCallback(async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, []);
  async function refresh(preferred = name, start = offset) {
    const list = await api<string[]>("/collections");
    const current = list.includes(preferred) ? preferred : list[0] || "";
    setNames(list);
    setName(current);
    setPage(undefined);
    setHits(undefined);
    if (!current) return;
    let data = await api<Page>("/collections/" + current + "/page/" + start);
    if (!data.items.length && start) {
      start = 0;
      data = await api<Page>("/collections/" + current + "/page/0");
    }
    setPage(data);
    setOffset(start);
  }
  useEffect(() => {
    const ping = () =>
      api("/health")
        .then(() => setOnline(true))
        .catch(() => setOnline(false));
    ping();
    run(() => refresh());
    const timer = setInterval(ping, 5000);
    return () => clearInterval(timer);
  }, []);
  function open(mode: string) {
    setError("");
    setModal(mode);
    dialog.current?.showModal();
  }
  const inspect = useCallback(
    (n: number) =>
      run(async () => {
        const data = await api<Data>(path + "/records/" + n);
        setRecord(data);
        setId(n);
        open("Edit record");
      }),
    [path, run],
  );
  function close() {
    dialog.current?.close();
    setModal("");
  }
  function submit(form: HTMLFormElement) {
    const f = new FormData(form),
      v = (key: string) => String(f.get(key) || "");
    run(async () => {
      if (modal === "Create collection") {
        await api("/collections/" + v("name"), "PUT", {
          dimensions: Number(v("dimensions")),
        });
        close();
        await refresh(v("name"), 0);
        return;
      }
      const raw = v("vector").trim();
      if (/(^|,)\s*(,|$)/.test(raw)) {
        throw Error("Missing coordinate. Enter 0 explicitly for a zero value.");
      }
      const vector = raw.split(/[\s,]+/).map(Number);
      if (
        vector.length !== page?.dimensions ||
        !vector.every(Number.isFinite) ||
        !vector.some(Boolean)
      )
        throw Error(
          "Enter " +
            page?.dimensions +
            " finite coordinates, with at least one nonzero value.",
        );
      if (modal === "Similarity search") {
        setHits(
          await api<Hit[]>(path + "/search", "POST", {
            vector,
            k: Number(v("k")),
          }),
        );
        close();
        return;
      }
      const edit = modal === "Edit record";
      const saved = await api<{ id: number }>(
        path + "/records" + (edit ? "/" + id : ""),
        edit ? "PUT" : "POST",
        { vector, title: v("title"), tag: v("tag") },
      );
      close();
      await refresh(
        name,
        edit ? offset : Math.floor((page?.total || 0) / 100) * 100,
      );
      if (!edit) setId(saved.id);
    });
  }
  const edit = modal === "Edit record",
    search = modal === "Similarity search";
  return (
    <>
      <header>
        <strong>
          <i>⟩</i> KET <span>Studio</span>
        </strong>
        <small className={online ? "online" : ""}>
          ● {online ? "Connected" : "Offline"} · :8080
        </small>
      </header>
      <div className="shell" inert={busy}>
        <aside>
          <button className="new" onClick={() => open("Create collection")}>
            <Plus /> New collection
          </button>
          <label>Collections · {names.length}</label>
          {names.map((n) => (
            <button
              key={n}
              className={name === n ? "active" : ""}
              onClick={() => run(() => refresh(n, 0))}
            >
              <Database />
              {n}
            </button>
          ))}
          <button
            className="bench"
            onClick={() =>
              run(async () => {
                setBench(await api<string>("/bench", "POST"));
                open("Benchmark");
              })
            }
          >
            <ChartNoAxesColumn /> Run benchmark
          </button>
        </aside>
        <main>
          <div className="bar">
            <div>
              <label>Workspace / Collections</label>
              <h1>{name || "Your workspace"}</h1>
            </div>
            <button aria-label="Refresh" onClick={() => run(() => refresh())}>
              <RefreshCw />
            </button>
            {page && (
              <>
                <button onClick={() => open("Similarity search")}>
                  <Search /> Search
                </button>
                <button
                  className="primary"
                  onClick={() => open("Insert record")}
                >
                  <Plus /> Insert
                </button>
              </>
            )}
          </div>
          {error && !modal && <p role="alert">{error}</p>}
          {!name && !busy && (
            <section className="empty">
              <Box size={40} />
              <h2>Create your first collection</h2>
              <p>Choose a name and the number of coordinates in each vector.</p>
              <button
                className="primary"
                onClick={() => open("Create collection")}
              >
                Create collection
              </button>
            </section>
          )}
          {page && (
            <>
              <div className="metrics">
                {[
                  ["Live vectors", page.total],
                  ["Dimensions", page.dimensions],
                  ["Deleted slots", page.slots - page.total],
                ].map(([l, n]) => (
                  <section key={l}>
                    <label>{l}</label>
                    <b>{n}</b>
                  </section>
                ))}
              </div>
              <section className="space">
                <div className="bar">
                  <h3>Vector space</h3>
                  <small>First 3 coordinates · Drag to rotate</small>
                </div>
                <Space items={page.items} select={inspect} />
              </section>
              <section>
                <div className="bar">
                  <h3>{hits ? "Search results · cosine" : "Records"}</h3>
                  {hits ? (
                    <button onClick={() => setHits(undefined)}>
                      Clear search
                    </button>
                  ) : (
                    <>
                      <small>
                        {page.total ? offset + 1 : 0}–
                        {offset + page.items.length} of {page.total}
                      </small>
                      <button
                        aria-label="Previous"
                        disabled={!offset}
                        onClick={() => run(() => refresh(name, offset - 100))}
                      >
                        <ArrowLeft />
                      </button>
                      <button
                        aria-label="Next"
                        disabled={offset + 100 >= page.total}
                        onClick={() => run(() => refresh(name, offset + 100))}
                      >
                        <ArrowRight />
                      </button>
                    </>
                  )}
                </div>
                {(hits || page.items).map((row) => (
                  <button
                    className="row"
                    key={row.id}
                    onClick={() => inspect(row.id)}
                  >
                    <code>#{row.id}</code>
                    {"score" in row ? (
                      <>
                        <span>Record {row.id}</span>
                        <code>{row.score.toFixed(6)}</code>
                      </>
                    ) : (
                      <>
                        <span>{row.title || "Untitled"}</span>
                        <small>{row.tag}</small>
                      </>
                    )}
                    <ArrowRight />
                  </button>
                ))}
                {!(hits || page.items).length && (
                  <p>No records yet. Insert a vector to see it here.</p>
                )}
              </section>
            </>
          )}
        </main>
      </div>
      {busy && <div className="busy">Working…</div>}
      <dialog
        ref={dialog}
        onCancel={(e) => {
          if (busy) e.preventDefault();
          else setModal("");
        }}
      >
        <div className="bar">
          <h2>
            {modal}
            {edit ? " #" + id : ""}
          </h2>
          <button aria-label="Close" disabled={busy} onClick={close}>
            <X />
          </button>
        </div>
        {modal === "Benchmark" ? (
          <>
            <p>2,000 synthetic vectors · 32 dimensions · recall@10</p>
            {bench.split("\n").map((line, i) => {
              const score = line.match(/recall@10=(\d+)/);
              return (
                <div key={i}>
                  <code>{line}</code>
                  {score && <progress max="1000" value={score[1]} />}
                </div>
              );
            })}
          </>
        ) : modal === "Delete record" ? (
          <>
            <p>
              Permanently delete record #{id} from {name}?
            </p>
            <button
              disabled={busy}
              className="danger"
              onClick={() =>
                run(async () => {
                  await api(path + "/records/" + id, "DELETE");
                  close();
                  await refresh();
                })
              }
            >
              Confirm deletion
            </button>
          </>
        ) : (
          modal && (
            <form
              key={modal}
              onSubmit={(e) => {
                e.preventDefault();
                submit(e.currentTarget);
              }}
            >
              {modal === "Create collection" ? (
                <>
                  <label>
                    Name
                    <input
                      required
                      name="name"
                      pattern="[A-Za-z0-9_\-]{1,64}"
                      placeholder="research"
                    />
                  </label>
                  <label>
                    Dimensions
                    <input
                      required
                      name="dimensions"
                      type="number"
                      min="1"
                      max="65536"
                      defaultValue="3"
                    />
                  </label>
                </>
              ) : (
                <>
                  {!search && (
                    <>
                      <label>
                        Title
                        <input
                          name="title"
                          defaultValue={edit ? record?.title : ""}
                        />
                      </label>
                      <label>
                        Tag
                        <input
                          name="tag"
                          defaultValue={edit ? record?.tag : ""}
                        />
                      </label>
                    </>
                  )}
                  <label>
                    Vector · {page?.dimensions} coordinates
                    <textarea
                      required
                      name="vector"
                      defaultValue={edit ? record?.vector.join(", ") : ""}
                      placeholder="0.9, 0.8, 0.1"
                    />
                  </label>
                  {search && (
                    <label>
                      Top K
                      <input
                        required
                        name="k"
                        type="number"
                        min="1"
                        max="1000"
                        defaultValue="5"
                      />
                    </label>
                  )}
                </>
              )}
              <div className="bar">
                {edit && (
                  <button
                    disabled={busy}
                    type="button"
                    className="danger"
                    onClick={() => setModal("Delete record")}
                  >
                    <Trash2 /> Delete
                  </button>
                )}
                <button disabled={busy} className="primary">
                  {edit ? "Save changes" : modal}
                </button>
              </div>
            </form>
          )
        )}
        {error && <p role="alert">{error}</p>}
      </dialog>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
