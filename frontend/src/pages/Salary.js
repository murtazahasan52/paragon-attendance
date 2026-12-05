import React, { useCallback, useEffect, useState } from "react";
import { api, inr, monthLabel, fmtDate, downloadFile, printPage, useLiveSync } from "../api";
import { Modal, SlipView, WaBadge } from "../components";

export default function Salary({ month }) {
  const [p, setP] = useState(null);
  const [slip, setSlip] = useState(null);
  const [sheet, setSheet] = useState(false); // simple sheet: name, present, absent, days, gross
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [send, setSend] = useState(true);
  const [ask, setAsk] = useState(null); // rows waiting for confirmation in the Generate window

  const load = useCallback(() => api(`/payroll?month=${month}`).then(setP).catch((e) => setErr(e.message)), [month]);
  useEffect(() => { setP(null); setSlip(null); load(); }, [load]);
  useLiveSync(load);
  const flash = (m) => { setMsg(m); setTimeout(() => setMsg(""), 4000); };

  const saveDeduction = async (row, val) => {
    setErr("");
    const v = val === "" ? null : Number(val);
    if (v != null && (v < 0 || v > row.advance_outstanding || v > row.gross)) {
      setErr(`${row.name}: deduction must be between 0 and ${inr(Math.min(row.advance_outstanding, row.gross))}`);
      load();
      return;
    }
    await api("/payroll/draft", { method: "PUT", body: { month, employee_id: row.employee_id, advance_deduction: v } });
    load();
  };
  // Step 1: open the window that asks advance deductions and round off
  const generate = (ids) => {
    const rows = p.rows.filter((r) => !r.generated && (!ids.length || ids.includes(r.employee_id)));
    if (rows.length) { setSlip(null); setAsk(rows); }
  };
  // Step 2: called by the window once everything is answered
  const doGenerate = async (rows, deductions, roundOff, blankAs, payments) => {
    setAsk(null);
    setBusy(true); setErr("");
    try {
      const r = await api("/payroll/generate", { method: "POST", body: {
        month, employee_ids: rows.map((x) => x.employee_id), deductions, round_off: roundOff, blank_as: blankAs, payments, send_whatsapp: send } });
      flash(`${r.created} slip(s) generated${send ? ". WhatsApp messages are being sent." : "."}`);
      if (r.errors.length) setErr(r.errors.join(" | "));
      setTimeout(load, 2500);
      load();
    } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  const cancel = async (row) => {
    if (!window.confirm(`Cancel ${row.name}'s slip for ${monthLabel(month)}? Attendance unlocks and the slip can be generated again.`)) return;
    try { await api(`/slips/${row.id}`, { method: "DELETE" }); setSlip(null); load(); } catch (x) { setErr(x.message); }
  };
  const resend = async (row) => {
    try { const r = await api(`/slips/${row.id}/send`, { method: "POST" }); flash(`WhatsApp: ${r.status}${r.status !== "sent" ? " (" + r.response + ")" : ""}`); load(); }
    catch (x) { setErr(x.message); }
  };
  const csv = () => {
    const head = ["Code", "Name", "Type", "Monthly salary", "Present", "Half days", "Absent", "Days worked", "Daily rate", "Gross", "Advance deduction", "Round off", "Net", "Status"];
    const lines = p.rows.map((r) => [r.code, r.name, r.salary_type === "fixed" ? "Fixed" : "Per day", r.monthly_salary, r.present, r.half_days, r.absent,
      r.days_worked, r.daily_rate ?? "", r.gross, r.advance_deduction, r.round_off || 0, r.net, r.generated ? "Generated" : "Draft"]);
    lines.push(["", "TOTAL", "", "", "", "", "", "", "", p.total_gross, p.total_deduction, "", p.total_net, ""]);
    const text = [head, ...lines].map((l) => l.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
    downloadFile(`Paragon-Salary-${month}.csv`, "text/csv", text);
  };

  if (!p) return <div className="muted pad">{err || "Loading…"}</div>;
  if (slip) {
    const row = p.rows.find((r) => r.employee_id === slip) || {};
    return (
      <SlipView row={row} calc={p.calc} company={p.company_name} month={month} onBack={() => setSlip(null)}
        actions={row.generated ? <>
          <button className="btn" onClick={() => resend(row)}>Send on WhatsApp again</button>{" "}
          <button className="btn danger" onClick={() => cancel(row)}>Cancel slip</button>
        </> : <button className="btn" onClick={() => generate([row.employee_id])}>Generate this slip</button>} />
    );
  }
  if (sheet) {
    const t = (k) => p.rows.reduce((a, r) => a + Number(r[k] || 0), 0);
    const sheetCsv = () => {
      const head = ["Sr", "Name", "Present", "Half days", "Absent", "Days worked", "Gross"];
      const lines = p.rows.map((r, i) => [i + 1, r.name, r.present, r.half_days, r.absent, r.days_worked, r.gross]);
      lines.push(["", "Total", t("present"), t("half_days"), t("absent"), t("days_worked"), t("gross")]);
      downloadFile(`Paragon-Attendance-Gross-${month}.csv`, "text/csv", [head, ...lines].map((l) => l.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\n"));
    };
    return (
      <div>
        <div className="toolbar no-print">
          <button className="btn" onClick={() => setSheet(false)}>← Back</button>
          <div className="row-inline">
            <button className="btn" onClick={sheetCsv}>Export Excel (CSV)</button>
            <button className="btn primary" onClick={() => printPage(`Attendance and gross ${monthLabel(month)}`)}>Print / Save PDF</button>
          </div>
        </div>
        <div className="card print-area">
          <div className="slip-head">
            <div className="brand big">{(p.company_name || "Paragon").toUpperCase()}</div>
            <div>Attendance &amp; gross salary sheet, {monthLabel(month)}</div>
          </div>
          <table className="grid-table">
            <thead><tr><th>Sr</th><th>Name</th><th className="r">Present</th><th className="r">Half days</th><th className="r">Absent</th><th className="r">Days worked</th><th className="r">Gross</th></tr></thead>
            <tbody>{p.rows.map((r, i) => (
              <tr key={r.employee_id}><td>{i + 1}</td><td><b>{r.name}</b></td><td className="r">{r.present}</td><td className="r">{r.half_days}</td>
                <td className="r">{r.absent}</td><td className="r">{r.days_worked}</td><td className="r"><b>{inr(r.gross)}</b></td></tr>
            ))}</tbody>
            <tfoot><tr><td></td><td><b>Total ({p.rows.length} employees)</b></td><td className="r"><b>{t("present")}</b></td><td className="r"><b>{t("half_days")}</b></td>
              <td className="r"><b>{t("absent")}</b></td><td className="r"><b>{t("days_worked")}</b></td><td className="r"><b>{inr(t("gross"))}</b></td></tr></tfoot>
          </table>
        </div>
      </div>
    );
  }
  const pending = p.rows.filter((r) => !r.generated);
  return (
    <div>
      <div className="info-bar no-print">
        Salary month: <b>1 to {new Date(+month.slice(0, 4), +month.slice(5), 0).getDate()} {monthLabel(month)}</b> · Salary day: <b>{fmtDate(p.salary_date)}</b>.
        {" "}Check the advance deductions below, then click <b>Generate</b> to finalise. Each employee gets their slip on WhatsApp only then.
        {" "}Working days in {p.calc.year}: <b>{p.calc.working_days}</b> ({p.calc.days_in_year} − {p.calc.sundays} Sundays − {p.calc.paid_holidays} holidays).
      </div>
      <div className="toolbar no-print">
        <label className="check inline"><input type="checkbox" checked={send} onChange={(e) => setSend(e.target.checked)} /> Send slip to employee on WhatsApp</label>
        <div className="row-inline">
          <button className="btn" onClick={() => setSheet(true)}>Attendance &amp; gross sheet</button>
          <button className="btn" onClick={csv}>Export Excel (CSV)</button>
          <button className="btn" onClick={() => printPage(`Salary sheet ${monthLabel(month)}`)}>Print sheet</button>
          <button className="btn primary" disabled={busy || !pending.length} onClick={() => generate([])}>
            {busy ? "Generating…" : `Generate ${pending.length} slip(s)`}
          </button>
        </div>
      </div>
      {msg && <div className="okmsg">{msg}</div>}
      {err && <div className="error" onClick={() => setErr("")}>{err}</div>}
      {ask && <GenerateDialog rows={ask} month={month} send={send} onCancel={() => setAsk(null)} onConfirm={doGenerate} />}
      <div className="card flush scroll print-area">
        <div className="print-only print-head">{p.company_name}: Salary sheet, {monthLabel(month)}</div>
        <table className="grid-table cards">
          <thead>
            <tr><th>Name</th><th>Type</th><th className="r">Monthly</th><th className="r">P / H / A</th><th className="r">Days</th><th className="r">Daily rate</th>
              <th className="r">Gross</th><th className="r">Advance due</th><th className="r">Advance deduction</th><th className="r">Net pay</th><th>Status</th><th className="no-print"></th></tr>
          </thead>
          <tbody>
            {p.rows.map((r) => (
              <tr key={r.employee_id} className={r.generated ? "done" : ""}>
                <td className="card-title"><b>{r.name}</b>{r.code && <div className="muted small">{r.code}</div>}</td>
                <td data-label="Type"><span className={"tag " + r.salary_type}>{r.salary_type === "fixed" ? "Fixed" : "Per day"}</span></td>
                <td data-label="Monthly" className="r">{inr(r.monthly_salary)}</td>
                <td data-label="P / H / A" className="r nowrap">{r.present} / {r.half_days} / {r.absent}{!r.generated && r.blank_days > 0 && <div className="small" style={{ color: "#b45309" }}>{r.blank_days} not marked</div>}</td>
                <td data-label="Days worked" className="r">{r.days_worked}{r.override != null && <span className="tag mini" title="Entered manually">M</span>}</td>
                <td data-label="Daily rate" className="r">
                  {r.daily_rate != null ? <>{inr(r.daily_rate)}<div className="muted small nowrap">{inr(r.monthly_salary)} × 12 ÷ {p.calc.working_days}</div><div className="muted small nowrap">{r.days_worked} × {inr(r.daily_rate)}</div></>
                    : <>{inr(r.absent_rate ?? r.monthly_salary / 26)}<div className="muted small nowrap">{inr(r.monthly_salary)} ÷ 26</div>
                      <div className="muted small nowrap">{r.absent} absent − {r.free_absent ?? 2} allowed = {r.deduct_days ?? Math.max(0, r.absent - 2)} × {inr(r.absent_rate ?? r.monthly_salary / 26)}</div>
                      {!!r.absent_deduction && <div className="small nowrap" style={{ color: "#b91c1c" }}>− {inr(r.absent_deduction)}</div>}</>}
                </td>
                <td data-label="Gross" className="r">{inr(r.gross)}</td>
                <td data-label="Advance due" className="r">{r.advance_outstanding ? inr(r.advance_outstanding) : "—"}</td>
                <td data-label="Advance deduction" className="r">
                  {r.generated || !r.advance_outstanding ? (r.advance_deduction ? "− " + inr(r.advance_deduction) : "—") : (
                    <input className="ded no-print-input" type="number" min="0" step="1"
                      defaultValue={r.advance_deduction} key={month + r.employee_id + r.advance_deduction}
                      title={`Suggested by plan: ${inr(r.suggested_deduction)}`}
                      onBlur={(e) => Number(e.target.value) !== r.advance_deduction && saveDeduction(r, e.target.value)} />
                  )}
                </td>
                <td data-label="Net pay" className="r net-cell"><b>{inr(r.net)}</b>{r.paid_amount != null && Math.abs(r.paid_amount - r.net) >= 0.01 && <div className="small nowrap">paid {inr(r.paid_amount)}</div>}{!!r.round_off && <div className="muted small nowrap">round off {r.round_off > 0 ? "+" : "−"}{inr(Math.abs(r.round_off))}</div>}</td>
                <td data-label="Status">{r.generated ? <><span className="tag ok">Generated</span> <WaBadge status={r.wa_status} /></> : <span className="tag muted-tag">Draft</span>}</td>
                <td className="r nowrap no-print card-actions">
                  <button className="btn sm" onClick={() => setSlip(r.employee_id)}>{r.generated ? "Slip" : "Preview"}</button>
                  {!r.generated && <>{" "}<button className="btn sm primary" disabled={busy} onClick={() => generate([r.employee_id])}>Generate</button></>}
                </td>
              </tr>
            ))}
            {!p.rows.length && <tr><td colSpan="12" className="muted pad">No employees.</td></tr>}
          </tbody>
          <tfoot>
            <tr className="mobile-total"><td colSpan="12"><b>Total net pay: {inr(p.total_net)}</b> <span className="muted">(gross {inr(p.total_gross)}, advance − {inr(p.total_deduction)})</span></td></tr>
            <tr className="desk-total"><td colSpan="6" className="r"><b>Total</b></td><td className="r"><b>{inr(p.total_gross)}</b></td><td></td>
              <td className="r">− {inr(p.total_deduction)}</td><td className="r"><b>{inr(p.total_net)}</b></td><td></td><td className="no-print"></td></tr>
          </tfoot>
        </table>
      </div>
      <p className="muted small no-print">Advance deduction starts at the amount from the advance plan. Change it for this month before generating; it saves when you leave the box.</p>
    </div>
  );
}

/* Asked before slips are generated:
   1. employees with unmarked (blank) working days: count them as Absent, Present, or leave blank
   2. how much advance to deduct, for every employee who has an advance (even when a fixed plan exists)
   3. for every net pay that is not a round figure: round it off, or keep it as it is
   4. actual amount paid and payment mode (extra paid is only noted on the slip, never added to advance) */
export const PAY_MODES = ["Cash", "Bank transfer", "UPI", "Cheque"];

function GenerateDialog({ rows, month, send, onCancel, onConfirm }) {
  const blankRows = rows.filter((r) => r.blank_days > 0);
  const [blankAs, setBlankAs] = useState({}); // employee_id -> "A" | "P" | "skip"
  const advRows = rows.filter((r) => r.advance_outstanding > 0);
  const [ded, setDed] = useState(() => Object.fromEntries(advRows.map((r) => [r.employee_id, String(r.advance_deduction ?? r.suggested_deduction ?? 0)])));
  const [step, setStep] = useState(10);
  const [choice, setChoice] = useState({}); // employee_id -> "round" | "keep"
  const [paid, setPaid] = useState({}); // employee_id -> amount typed (blank = net pay)
  const [mode, setMode] = useState({}); // employee_id -> payment mode
  const [ref, setRef] = useState({});

  // gross after the blank-day choice (same rule as the server)
  const grossOf = (r) => {
    const b = r.blank_days || 0, as = blankAs[r.employee_id];
    if (!b || !as || as === "skip") return r.gross;
    const ms = Number(r.monthly_salary);
    if (r.salary_type === "fixed") return as === "A" ? Math.round(ms) - Math.min(Math.round(Math.max(0, r.absent + b - (r.free_absent ?? 2)) * ms / 26), Math.round(ms)) : r.gross;
    return as === "P" ? Math.round((r.days_worked + b) * (r.daily_rate || 0)) : r.gross;
  };
  const dedOf = (r) => (r.advance_outstanding > 0 ? Number(ded[r.employee_id] || 0) : 0);
  const maxDed = (r) => Math.min(r.advance_outstanding, grossOf(r));
  const bad = advRows.filter((r) => ded[r.employee_id] === "" || isNaN(Number(ded[r.employee_id])) || dedOf(r) < 0 || dedOf(r) > maxDed(r) + 0.001);
  const netOf = (r) => Math.round((grossOf(r) - dedOf(r)) * 100) / 100;
  const roundedOf = (r) => Math.round(netOf(r) / step) * step;
  const odd = rows.filter((r) => Math.abs(netOf(r) - roundedOf(r)) > 0.001);
  const unanswered = odd.filter((r) => !choice[r.employee_id]);
  const setAll = (v) => setChoice(Object.fromEntries(odd.map((r) => [r.employee_id, v])));
  const finalNetOf = (r) => (choice[r.employee_id] === "round" ? roundedOf(r) : netOf(r));
  const paidOf = (r) => (paid[r.employee_id] === undefined || paid[r.employee_id] === "" ? finalNetOf(r) : Number(paid[r.employee_id]));
  const badPaid = rows.filter((r) => isNaN(paidOf(r)) || paidOf(r) < 0);
  const blankLeft = blankRows.filter((r) => !blankAs[r.employee_id]);
  const modeLeft = rows.filter((r) => !mode[r.employee_id]);

  const confirm = () => {
    const deductions = Object.fromEntries(advRows.map((r) => [r.employee_id, dedOf(r)]));
    const roundOff = {};
    odd.forEach((r) => { if (choice[r.employee_id] === "round") roundOff[r.employee_id] = Math.round((roundedOf(r) - netOf(r)) * 100) / 100; });
    const blank = Object.fromEntries(blankRows.map((r) => [r.employee_id, blankAs[r.employee_id] === "skip" ? "" : blankAs[r.employee_id]]));
    const payments = Object.fromEntries(rows.map((r) => [r.employee_id, { amount: paidOf(r), mode: mode[r.employee_id] || "", ref: ref[r.employee_id] || "" }]));
    onConfirm(rows, deductions, roundOff, blank, payments);
  };
  let n = 0;
  const num = () => `${++n}. `;

  return (
    <Modal title={`Generate ${rows.length} salary slip${rows.length === 1 ? "" : "s"}: ${monthLabel(month)}`} onClose={onCancel} wide>
      {blankRows.length > 0 && <>
        <h4 className="gen-h">{num()}Days not marked</h4>
        <p className="muted small">These employees have working days (not Sunday / holiday) with no attendance marked. How should they be counted? Fixed salary: 2 absent days are allowed, the rest are deducted at salary ÷ 26.</p>
        <table className="grid-table gen-table">
          <thead><tr><th>Name</th><th>Type</th><th className="r">Not marked</th><th>Count as</th><th className="r">Gross</th></tr></thead>
          <tbody>{blankRows.map((r) => {
            const c = blankAs[r.employee_id];
            return (
              <tr key={r.employee_id}>
                <td><b>{r.name}</b></td><td>{r.salary_type === "fixed" ? "Fixed" : "Per day"}</td><td className="r">{r.blank_days} days</td>
                <td><div className="seg-switch small-seg">
                  <button type="button" className={"opt A" + (c === "A" ? " on" : "")} onClick={() => setBlankAs({ ...blankAs, [r.employee_id]: "A" })}>Absent</button>
                  <button type="button" className={"opt P" + (c === "P" ? " on" : "")} onClick={() => setBlankAs({ ...blankAs, [r.employee_id]: "P" })}>Present</button>
                  <button type="button" className={"opt H" + (c === "skip" ? " on" : "")} onClick={() => setBlankAs({ ...blankAs, [r.employee_id]: "skip" })}>Leave blank</button>
                </div></td>
                <td className="r">{inr(grossOf(r))}</td>
              </tr>);
          })}</tbody>
        </table>
      </>}

      {advRows.length > 0 && <>
        <h4 className="gen-h">{num()}Advance to deduct this month</h4>
        <p className="muted small">These employees have an advance. Enter how much to deduct from this month's salary (0 for nothing).</p>
        <table className="grid-table gen-table">
          <thead><tr><th>Name</th><th className="r">Gross</th><th className="r">Advance due</th><th className="r">Plan says</th><th className="r">Deduct now</th></tr></thead>
          <tbody>{advRows.map((r) => (
            <tr key={r.employee_id}>
              <td><b>{r.name}</b></td><td className="r">{inr(grossOf(r))}</td><td className="r">{inr(r.advance_outstanding)}</td>
              <td className="r muted">{inr(r.suggested_deduction)}</td>
              <td className="r"><input className={"ded" + (bad.includes(r) ? " invalid" : "")} type="number" min="0" step="1" max={maxDed(r)}
                value={ded[r.employee_id]} onChange={(e) => { setDed({ ...ded, [r.employee_id]: e.target.value }); setChoice((c) => ({ ...c, [r.employee_id]: undefined })); }} /></td>
            </tr>))}
          </tbody>
        </table>
        {bad.length > 0 && <div className="error">Deduction must be between 0 and the smaller of gross pay and advance due: {bad.map((r) => r.name).join(", ")}</div>}
      </>}

      <h4 className="gen-h">{num()}Round off net pay</h4>
      {odd.length === 0 ? <p className="muted small">All net pay amounts are already round figures (multiples of ₹{step}).</p> : <>
        <div className="toolbar gen-tools">
          <label className="inline">Round to nearest&nbsp;
            <select value={step} onChange={(e) => { setStep(Number(e.target.value)); setChoice({}); }}>
              {[10, 50, 100].map((v) => <option key={v} value={v}>₹{v}</option>)}
            </select>
          </label>
          <div className="row-inline">
            <button className="btn sm" onClick={() => setAll("round")}>Round off all</button>
            <button className="btn sm" onClick={() => setAll("keep")}>Keep all as is</button>
          </div>
        </div>
        <table className="grid-table gen-table">
          <thead><tr><th>Name</th><th className="r">Net pay</th><th className="r">Rounded</th><th>Choose</th></tr></thead>
          <tbody>{odd.map((r) => {
            const diff = Math.round((roundedOf(r) - netOf(r)) * 100) / 100;
            const c = choice[r.employee_id];
            return (
              <tr key={r.employee_id}>
                <td><b>{r.name}</b></td><td className="r">{inr(netOf(r))}</td>
                <td className="r">{inr(roundedOf(r))} <span className="muted small">({diff > 0 ? "+" : "−"}{inr(Math.abs(diff))})</span></td>
                <td><div className="seg-switch small-seg">
                  <button type="button" className={"opt P" + (c === "round" ? " on" : "")} onClick={() => setChoice({ ...choice, [r.employee_id]: "round" })}>Round off</button>
                  <button type="button" className={"opt H" + (c === "keep" ? " on" : "")} onClick={() => setChoice({ ...choice, [r.employee_id]: "keep" })}>Keep {inr(netOf(r))}</button>
                </div></td>
              </tr>);
          })}</tbody>
        </table>
      </>}

      <h4 className="gen-h">{num()}Amount paid and payment mode</h4>
      <p className="muted small">Enter what you are actually paying if it is different from the net pay. Any extra paid is only noted on the slip; it is not added to the advance.</p>
      <div className="toolbar gen-tools">
        <label className="inline">Mode for all&nbsp;
          <select value="" onChange={(e) => e.target.value && setMode(Object.fromEntries(rows.map((r) => [r.employee_id, e.target.value])))}>
            <option value="">Choose…</option>{PAY_MODES.map((m) => <option key={m}>{m}</option>)}
          </select>
        </label>
      </div>
      <table className="grid-table gen-table">
        <thead><tr><th>Name</th><th className="r">Net pay</th><th className="r">Amount paid</th><th>Mode</th><th>Ref / UTR / cheque no.</th></tr></thead>
        <tbody>{rows.map((r) => {
          const diff = Math.round((paidOf(r) - finalNetOf(r)) * 100) / 100;
          return (
            <tr key={r.employee_id}>
              <td><b>{r.name}</b></td><td className="r">{inr(finalNetOf(r))}</td>
              <td className="r"><input className={"ded" + (badPaid.includes(r) ? " invalid" : "")} type="number" min="0" step="1"
                placeholder={String(finalNetOf(r))} value={paid[r.employee_id] ?? ""} onChange={(e) => setPaid({ ...paid, [r.employee_id]: e.target.value })} />
                {Math.abs(diff) >= 0.01 && !isNaN(diff) && <div className="small nowrap" style={{ color: diff > 0 ? "#b45309" : "#b91c1c" }}>{diff > 0 ? "extra" : "less"} {inr(Math.abs(diff))}</div>}</td>
              <td><select value={mode[r.employee_id] || ""} onChange={(e) => setMode({ ...mode, [r.employee_id]: e.target.value })}>
                <option value="">Choose…</option>{PAY_MODES.map((m) => <option key={m}>{m}</option>)}</select></td>
              <td><input value={ref[r.employee_id] || ""} onChange={(e) => setRef({ ...ref, [r.employee_id]: e.target.value })} placeholder="optional" /></td>
            </tr>);
        })}</tbody>
      </table>
      {badPaid.length > 0 && <div className="error">Amount paid must be 0 or more: {badPaid.map((r) => r.name).join(", ")}</div>}

      <p className="muted small mt">Attendance for these employees will be locked for {monthLabel(month)}.{send ? " Each employee gets the slip on WhatsApp." : " WhatsApp sending is off."}</p>
      <div className="actions">
        <button className="btn" onClick={onCancel}>Cancel</button>
        <button className="btn primary" disabled={bad.length > 0 || badPaid.length > 0 || unanswered.length > 0 || blankLeft.length > 0 || modeLeft.length > 0} onClick={confirm}>
          {blankLeft.length ? `Choose not-marked days for ${blankLeft.length} more`
            : unanswered.length ? `Choose round off for ${unanswered.length} more`
            : modeLeft.length ? `Choose payment mode for ${modeLeft.length} more`
            : `Generate ${rows.length} slip${rows.length === 1 ? "" : "s"}`}
        </button>
      </div>
    </Modal>
  );
}
