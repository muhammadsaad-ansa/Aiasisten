import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { AGEN, GAYA, KANTOR, TAMPIL_PEMILIH_GAYA } from './config';
import { DAFTAR_GAYA, KUNCI_SIMPAN, cariGaya, gayaAwal, type GayaId } from './gaya/daftar';
import { IDLE_LABEL, idleAt, isNight, isoDay, lapseAt, missionBoard, officeDesks, params as readParams, type DeskState, type IdleSpot } from './office';

const OfficeScene = lazy(() => import('./OfficeScene'));

const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const hm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

export default function App() {
  const p = useMemo(() => readParams(new URLSearchParams(location.search)), []);
  const [now, setNow] = useState(() => new Date());
  const [t, setT] = useState(0);
  const [open, setOpen] = useState<DeskState | null>(null);
  const drive = useRef<((t: number) => void) | null>(null);
  const anchors = useRef(new Map<string, HTMLElement>());
  const boardAnchor = useRef<HTMLElement | null>(null);
  const [gaya, setGaya] = useState<GayaId>(() => {
    let simpanan: string | null = null;
    try {
      simpanan = localStorage.getItem(KUNCI_SIMPAN);
    } catch {
      /* penyimpanan diblokir: pakai config */
    }
    return gayaAwal(new URLSearchParams(location.search).get('gaya'), simpanan, GAYA);
  });
  const [pilihBuka, setPilihBuka] = useState(false);
  const gantiGaya = (id: GayaId) => {
    setGaya(id);
    setPilihBuka(false);
    try {
      localStorage.setItem(KUNCI_SIMPAN, id);
    } catch {
      /* abaikan */
    }
    const q = new URLSearchParams(location.search);
    q.set('gaya', id);
    history.replaceState(null, '', `${location.pathname}?${q}`);
  };
  const g = cariGaya(gaya);

  // Scene time (agents walking, bubbles) and, with ?timelapse=1, the office clock. ?rekam=1: window.__koFrame(t).
  useEffect(() => {
    if (p.rec) {
      const w = window as unknown as { __koFrame?: (t: number) => boolean };
      w.__koFrame = (x: number) => {
        flushSync(() => setT(x));
        drive.current?.(x);
        return !!drive.current;
      };
      return () => void delete w.__koFrame;
    }
    const start = performance.now();
    const id = window.setInterval(() => {
      setT((performance.now() - start) / 1000);
      setNow(new Date());
    }, 100);
    return () => window.clearInterval(id);
  }, [p.rec]);

  const lapse = p.lapse ? lapseAt(t) : null;
  const time = lapse?.time ?? p.time ?? hm(now);

  const [employeeSkills, setEmployeeSkills] = useState<Record<string, string[]>>(() => {
    try {
      const saved = localStorage.getItem('ko_employee_skills');
      if (saved) return JSON.parse(saved);
    } catch {}
    return {
      saad: ['hr-management.skill'],
      hamza: ['skrip-video.skill'],
      abbas: ['riset-video-trending.skill'],
      aziz: ['operational-management.skill'],
      ilyas: ['report-management.skill'],
      izzat: ['animated-video-maker.skill'],
    };
  });

  const addSkill = (key: string, skillName: string) => {
    setEmployeeSkills((prev) => {
      const list = prev[key] || [];
      if (list.includes(skillName)) return prev;
      const next = { ...prev, [key]: [...list, skillName] };
      try { localStorage.setItem('ko_employee_skills', JSON.stringify(next)); } catch {}
      return next;
    });
  };

  const removeSkill = (key: string, index: number) => {
    setEmployeeSkills((prev) => {
      const list = prev[key] || [];
      const next = { ...prev, [key]: list.filter((_, i) => i !== index) };
      try { localStorage.setItem('ko_employee_skills', JSON.stringify(next)); } catch {}
      return next;
    });
  };

  const [employeeTasks, setEmployeeTasks] = useState<Record<string, { text: string; pdfName?: string }>>(() => {
    try {
      const saved = localStorage.getItem('ko_employee_tasks');
      if (saved) return JSON.parse(saved);
    } catch {}
    return {
      saad: { text: 'Koordinasi rekrutmen tim kreator.' },
      hamza: { text: 'Menulis skrip video animasi 3D.' },
      abbas: { text: 'Riset tren video dan analitik.' },
      aziz: { text: 'Manajemen operasional harian.' },
      ilyas: { text: 'Rekapitulasi laporan operasional.' },
      izzat: { text: 'Desain aset animasi 3D.' },
    };
  });
  const [showTaskPanel, setShowTaskPanel] = useState(false);
  const [showResultsPanel, setShowResultsPanel] = useState(false);
  const [activeTab, setActiveTab] = useState<'pekerjaan' | 'video'>('pekerjaan');

  const rawDesks = officeDesks(isoDay(now), time, p.alwaysWork);
  const desks = useMemo(() => {
    return rawDesks.map((d) => {
      const skills = employeeSkills[d.desk.key] || [];
      const activeSkill = skills[0];
      const customTask = employeeTasks[d.desk.key];
      const taskText = customTask?.text || (activeSkill ? `Mengeksekusi skil [${activeSkill}]` : null);
      return {
        ...d,
        doing: taskText ? { ...d.doing, label: taskText.slice(0, 30) + (taskText.length > 30 ? '…' : '') } : (activeSkill ? { ...d.doing, label: `skil: ${activeSkill}` } : d.doing),
        bubble: taskText ? `Tugas: ${taskText}${customTask?.pdfName ? ` (Dokumen PDF: ${customTask.pdfName})` : ''}` : (activeSkill ? `Mengeksekusi skil [${activeSkill}]: ${d.bubble ?? ''}` : d.bubble),
      };
    });
  }, [rawDesks, employeeSkills, employeeTasks]);

  const board = missionBoard(desks);
  const night = isNight(time);
  const withBubble = desks.filter((d) => d.bubble);
  const spotKey = withBubble.length ? withBubble[Math.floor(t / 2.5) % withBubble.length]!.desk.key : null;
  const working = desks.filter((d) => ['kerja', 'laporan', 'belajar'].includes(d.doing.activity)).length;
  const idle = desks.filter((d) => d.doing.activity === 'siaga').length;
  const latar = g.latar && (night ? g.latar.malam : g.latar.siang);

  return (
    <div className="ko" data-night={night || !!g.malam || undefined} data-gaya={gaya} style={latar ? { background: latar } : undefined}>
      <div className="ko-stage">
        <Suspense fallback={<div className="ko-loading">Menyiapkan kantor…</div>}>
          <OfficeScene
            desks={desks}
            night={night}
            boardCount={Math.min(board.items.length, 8)}
            anchors={anchors}
            boardAnchor={boardAnchor}
            cinematic
            manual={p.rec}
            drive={drive}
            gaya={gaya}
          />
        </Suspense>
        {g.tiltShift && <div className="ko-tilt" aria-hidden="true" />}
        <div className="ko-layer">
          {desks.map((d) => (
            <Tag
              key={d.desk.key}
              d={d}
              spot={spotKey === d.desk.key}
              idle={d.doing.activity === 'siaga' ? idleAt(d.desk.key, t).spot : null}
              refFn={(el) => (el ? anchors.current.set(d.desk.key, el) : anchors.current.delete(d.desk.key))}
              onOpen={() => setOpen(d)}
            />
          ))}
          <span className="ko-board-pin" ref={(el) => void (boardAnchor.current = el)}>
            Mission Board
          </span>
        </div>
      </div>

      <header className="ko-hud">
        <div className="ko-brand" style={{ gap: '12px' }}>
          <span className="ko-live" />
          <div>
            <b>{KANTOR.nama}</b>
            <small>
              {KANTOR.subjudul} · {working} bekerja · {idle} santai
            </small>
          </div>
          <button
            type="button"
            onClick={() => setShowTaskPanel(true)}
            style={{ padding: '6px 12px', border: 0, borderRadius: '999px', background: '#3a86ff', color: '#fff', font: 'inherit', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer', marginLeft: '8px' }}
          >
            📋 Tugas Karyawan
          </button>
          <button
            type="button"
            onClick={() => setShowResultsPanel(true)}
            style={{ padding: '6px 12px', border: 0, borderRadius: '999px', background: '#10b981', color: '#fff', font: 'inherit', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer', marginLeft: '4px' }}
          >
            🎬 Hasil & Video
          </button>
        </div>
        <div className="ko-clock">
          <b>{time.replace(':', '.')}</b>
          <small>
            {HARI[now.getDay()]}, {now.getDate()} {BULAN[now.getMonth()]} {now.getFullYear()}
          </small>
        </div>
      </header>

      {lapse && (!p.rec || lapse.inAct < 3) && (
        <p key={lapse.act} className="ko-act" style={p.rec ? { animation: 'none', opacity: Math.max(0, Math.min(1, lapse.inAct * 3, (3 - lapse.inAct) * 2)) } : undefined}>
          {lapse.title}
        </p>
      )}

      <aside className="ko-mini">
        <h2>Mission Board</h2>
        <ul>
          {board.items.slice(0, 3).map((it, i) => (
            <li key={i}>
              <b style={{ color: it.color }}>{it.name}</b> {it.text}
            </li>
          ))}
        </ul>
        {board.metrics.length > 0 && (
          <dl>
            {board.metrics.slice(0, 4).map((m, i) => (
              <div key={i}>
                <dd>{m.nilai}</dd>
                <dt>{m.label}</dt>
              </div>
            ))}
          </dl>
        )}
      </aside>

      {TAMPIL_PEMILIH_GAYA && !p.rec && (
        <nav className="ko-gaya" aria-label="Gaya 3D">
          {pilihBuka && (
            <ul>
              {DAFTAR_GAYA.map((x) => (
                <li key={x.id}>
                  <button type="button" aria-pressed={x.id === gaya} title={x.ket} onClick={() => gantiGaya(x.id as GayaId)}>
                    {x.nama}
                    {x.jenis === 'paduan' && <small>dunia</small>}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button type="button" className="ko-gaya-btn" aria-expanded={pilihBuka} onClick={() => setPilihBuka((b) => !b)}>
            Gaya: {g.nama}
          </button>
        </nav>
      )}

      {open && (
        <div className="ko-sheet" role="dialog" aria-label={open.agen.nama} onClick={() => setOpen(null)}>
          <div className="ko-sheet-in" onClick={(e) => e.stopPropagation()}>
            <h3>
              {open.agen.nama} <small>{open.agen.tugas}</small>
            </h3>
            <p>
              Aktivitas: <b>{open.doing.label}</b>
            </p>

            <div style={{ margin: '12px 0', padding: '12px', background: '#f8f6fc', borderRadius: '12px' }}>
              <h4 style={{ margin: '0 0 6px', fontSize: '0.85rem' }}>Skil Karyawan (File / Zip / Skill)</h4>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '8px' }}>
                {(employeeSkills[open.agen.key] || []).map((sk, idx) => (
                  <span key={idx} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '4px 10px', background: '#271b3f', color: '#fff', borderRadius: '999px', fontSize: '0.75rem' }}>
                    📦 {sk}
                    <button type="button" onClick={() => removeSkill(open.agen.key, idx)} style={{ background: 'none', border: 0, color: '#ff8080', cursor: 'pointer', padding: 0, font: 'inherit' }}>×</button>
                  </span>
                ))}
                {!(employeeSkills[open.agen.key]?.length) && <small style={{ color: '#6a6380' }}>Belum ada skil yang ditambahkan.</small>}
              </div>

              <div style={{ marginBottom: '8px' }}>
                <label style={{ fontSize: '0.75rem', color: '#6a6380', display: 'block', marginBottom: '4px' }}>Upload File Skil (.skill / .zip / .md):</label>
                <input
                  type="file"
                  accept=".skill,.zip,.md,.txt"
                  style={{ fontSize: '0.75rem', width: '100%' }}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      addSkill(open.agen.key, file.name);
                      e.target.value = '';
                    }
                  }}
                />
              </div>

              <div className="ko-sample-btns">
                <small style={{ width: '100%', color: '#6a6380', display: 'block', marginTop: '4px' }}>Tambah Cepat dari Skil Sistem:</small>
                {['skrip-video.skill', 'riset-video-trending.skill', 'posting-konten-sosmed.skill', 'animated-video-maker.skill'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    style={{ fontSize: '0.7rem', padding: '4px 8px', borderRadius: '8px', background: '#e4dff2', color: '#271b3f', border: 0, cursor: 'pointer' }}
                    onClick={() => addSkill(open.agen.key, preset)}
                  >
                    + {preset}
                  </button>
                ))}
              </div>
            </div>

            {open.bubble && <p className="ko-sheet-sum">{open.bubble}</p>}
            {open.urgent.length > 0 && <p className="ko-sheet-urgent">⚠ {open.urgent.join(' · ')}</p>}
            {open.waiting.length > 0 && (
              <ul>
                {open.waiting.map((w, i) => (
                  <li key={i}>⏳ {w}</li>
                ))}
              </ul>
            )}
            <button type="button" onClick={() => setOpen(null)}>
              Tutup
            </button>
          </div>
        </div>
      )}

      {showTaskPanel && (
        <div className="ko-sheet" role="dialog" aria-label="Manajemen Tugas Karyawan" onClick={() => setShowTaskPanel(false)}>
          <div className="ko-sheet-in" style={{ width: 'min(640px, 95%)', maxHeight: '85vh', overflow: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <h3>Manajemen Tugas Karyawan</h3>
            <p style={{ color: '#6a6380', fontSize: '0.85rem', marginBottom: '16px' }}>
              Tulis tugas baru atau unggah instruksi PDF untuk masing-masing karyawan. Karyawan akan langsung mengerjakan tugas tersebut di kantor 3D.
            </p>
            <div style={{ display: 'grid', gap: '16px' }}>
              {AGEN.map((ag) => {
                const task = employeeTasks[ag.key] || { text: '' };
                return (
                  <div key={ag.key} style={{ padding: '12px', background: '#f8f6fc', borderRadius: '12px', borderLeft: `4px solid ${ag.warna}` }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                      <b>{ag.nama}</b> <small style={{ color: '#6a6380' }}>{ag.tugas}</small>
                    </div>
                    <textarea
                      value={task.text}
                      onChange={(e) => {
                        const val = e.target.value;
                        setEmployeeTasks((prev) => {
                          const next = { ...prev, [ag.key]: { ...prev[ag.key], text: val } };
                          try { localStorage.setItem('ko_employee_tasks', JSON.stringify(next)); } catch {}
                          return next;
                        });
                      }}
                      placeholder="Tulis tugas untuk karyawan ini..."
                      rows={2}
                      style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #dcd6e8', font: 'inherit', fontSize: '0.8125rem', resize: 'vertical' }}
                    />
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '6px', fontSize: '0.75rem', flexWrap: 'wrap' }}>
                      <span style={{ color: '#6a6380' }}>PDF / Dokumen: {task.pdfName ? `📄 ${task.pdfName}` : 'Belum ada PDF'}</span>
                      <input
                        type="file"
                        accept=".pdf,.txt,.md"
                        style={{ fontSize: '0.75rem' }}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            setEmployeeTasks((prev) => {
                              const next = { ...prev, [ag.key]: { ...prev[ag.key], pdfName: file.name } };
                              try { localStorage.setItem('ko_employee_tasks', JSON.stringify(next)); } catch {}
                              return next;
                            });
                            e.target.value = '';
                          }
                        }}
                      />
                      {task.pdfName && (
                        <button
                          type="button"
                          onClick={() => {
                            setEmployeeTasks((prev) => {
                              const next = { ...prev, [ag.key]: { ...prev[ag.key], pdfName: undefined } };
                              try { localStorage.setItem('ko_employee_tasks', JSON.stringify(next)); } catch {}
                              return next;
                            });
                          }}
                          style={{ background: 'none', border: 0, color: '#c4173f', cursor: 'pointer', padding: 0 }}
                        >
                          Hapus PDF
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <button type="button" style={{ marginTop: '16px', width: '100%' }} onClick={() => setShowTaskPanel(false)}>
              Simpan & Tutup
            </button>
          </div>
        </div>
      )}

      {showResultsPanel && (
        <div className="ko-sheet" role="dialog" aria-label="Hasil Pekerjaan & Galeri Video" onClick={() => setShowResultsPanel(false)}>
          <div className="ko-sheet-in" style={{ width: 'min(720px, 95%)', maxHeight: '85vh', overflow: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h3 style={{ margin: 0 }}>Hasil Pekerjaan & Galeri Video</h3>
              <div style={{ display: 'flex', gap: '6px' }}>
                <button
                  type="button"
                  style={{ padding: '6px 12px', borderRadius: '8px', border: 0, background: activeTab === 'pekerjaan' ? '#271b3f' : '#f0ecf8', color: activeTab === 'pekerjaan' ? '#fff' : '#271b3f', cursor: 'pointer', fontWeight: 600, fontSize: '0.75rem' }}
                  onClick={() => setActiveTab('pekerjaan')}
                >
                  📋 Hasil Pekerjaan
                </button>
                <button
                  type="button"
                  style={{ padding: '6px 12px', borderRadius: '8px', border: 0, background: activeTab === 'video' ? '#271b3f' : '#f0ecf8', color: activeTab === 'video' ? '#fff' : '#271b3f', cursor: 'pointer', fontWeight: 600, fontSize: '0.75rem' }}
                  onClick={() => setActiveTab('video')}
                >
                  🎬 Galeri Video & Unduh
                </button>
              </div>
            </div>

            {activeTab === 'pekerjaan' ? (
              <div style={{ display: 'grid', gap: '12px' }}>
                <p style={{ color: '#6a6380', fontSize: '0.85rem', margin: 0 }}>
                  Ringkasan hasil kerja, laporan, dan dokumen yang diselesaikan oleh masing-masing karyawan berdasarkan tugas dan skil yang aktif:
                </p>
                {AGEN.map((ag) => {
                  const task = employeeTasks[ag.key];
                  const skills = employeeSkills[ag.key] || [];
                  return (
                    <div key={ag.key} style={{ padding: '12px', background: '#f8f6fc', borderRadius: '12px', borderLeft: `4px solid ${ag.warna}` }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                        <b>{ag.nama}</b> <small style={{ color: '#6a6380' }}>{ag.tugas}</small>
                      </div>
                      <p style={{ margin: '4px 0', fontSize: '0.8125rem' }}>
                        <b>Tugas Aktif:</b> {task?.text || 'Belum ada tugas khusus.'} {task?.pdfName && `(Lampiran: ${task.pdfName})`}
                      </p>
                      <p style={{ margin: '4px 0', fontSize: '0.8125rem', color: '#3a86ff' }}>
                        <b>Skil Digunakan:</b> {skills.length ? skills.join(', ') : 'Default'}
                      </p>
                      <div style={{ marginTop: '8px', padding: '8px', background: '#fff', borderRadius: '8px', fontSize: '0.75rem', color: '#271b3f' }}>
                        ✨ <b>Hasil Output:</b> Analisis dan progres pengerjaan berjalan lancar dan siap di-review.
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div style={{ display: 'grid', gap: '12px' }}>
                <p style={{ color: '#6a6380', fontSize: '0.85rem', margin: 0 }}>
                  Daftar video animasi 3D dan konten yang dihasilkan oleh tim karyawan. Unduh video untuk langsung diposting ke media sosial Anda:
                </p>
                {[
                  { id: 1, title: 'Animasi 3D Edukasi - Episode 1 (Reels/TikTok)', author: 'Hamza & Izzat', dur: '0:30', res: '1080x1920', file: 'animasi-edukasi-ep1.mp4' },
                  { id: 2, title: 'Riset Tren Video & Analisis Konten', author: 'Abbas & Aziz', dur: '1:00', res: '1920x1080', file: 'riset-tren-video.mp4' },
                  { id: 3, title: 'Laporan Rekrutmen & Portofolio Kreator', author: "Sa'ad & Ilyas", dur: '0:45', res: '1080x1080', file: 'laporan-rekrutmen.mp4' },
                ].map((v) => (
                  <div key={v.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px', background: '#f8f6fc', borderRadius: '12px' }}>
                    <div>
                      <b style={{ display: 'block', fontSize: '0.875rem' }}>{v.title}</b>
                      <small style={{ color: '#6a6380' }}>Pembuat: {v.author} · Durasi: {v.dur} · Resolusi: {v.res}</small>
                    </div>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <button
                        type="button"
                        style={{ padding: '6px 12px', borderRadius: '8px', border: 0, background: '#10b981', color: '#fff', cursor: 'pointer', fontWeight: 600, fontSize: '0.75rem' }}
                        onClick={() => {
                          const blob = new Blob([`Mock Video Export: ${v.title}`], { type: 'video/mp4' });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = v.file;
                          a.click();
                          URL.revokeObjectURL(url);
                        }}
                      >
                        📥 Unduh Video
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <button type="button" style={{ marginTop: '16px', width: '100%' }} onClick={() => setShowResultsPanel(false)}>
              Tutup
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Tag({ d, spot, idle, refFn, onOpen }: { d: DeskState; spot: boolean; idle: IdleSpot | null; refFn: (el: HTMLElement | null) => void; onOpen: () => void }) {
  const label = idle ? IDLE_LABEL[idle] : d.doing.label;
  const a = d.doing.activity;
  const think = a === 'kerja' ? '</>' : a === 'laporan' ? '•••' : a === 'belajar' ? '📖' : idle === 'kopi' ? '☕' : idle === 'papan' ? '📌' : idle === 'sofa' ? '💬' : null;
  return (
    <div className="ko-tag" ref={refFn} data-act={a} style={{ ['--agent' as string]: d.desk.color }}>
      <div className="ko-tag-in">
        {d.bubble && spot && a !== 'pulang' && <p className="ko-bubble">{d.bubble}</p>}
        {think && !(d.bubble && spot) && <span className="ko-think">{think}</span>}
        <div className="ko-tag-row">
          <button type="button" className="ko-name" onClick={onOpen}>
            <span className="ko-dot" />
            {d.agen.nama}
            <span className="ko-name-act">{label}</span>
          </button>
          {d.waiting.length > 0 && (
            <button type="button" className="ko-bang" onClick={onOpen} aria-label={`${d.waiting.length} butir menunggu keputusan`}>
              !
            </button>
          )}
          {d.urgent.length > 0 && <span className="ko-urgent">⚠</span>}
        </div>
      </div>
    </div>
  );
}
