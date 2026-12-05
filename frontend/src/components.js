import React from "react";
import { inr, monthLabel, printPage } from "./api";

export const Stat = ({ label, value, accent, tone }) => (
  <div className={"stat" + (accent ? " accent" : "") + (tone ? " " + tone : "")}>
    <div className="v">{value}</div>
    <div className="l">{label}</div>
  </div>
);

export function Modal({ title, onClose, children, wide }) {
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className={"card modal" + (wide ? " wide" : "")} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="btn sm" onClick={onClose}>✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export const WaBadge = ({ status }) => {
  if (!status) return null;
  const cls = status === "sent" ? "ok" : status === "failed" ? "bad" : "muted-tag";
  const label = status === "sent" ? "WhatsApp sent" : status === "failed" ? "WhatsApp failed" : status;
  return <span className={"tag " + cls}>{label}</span>;
};

/* Salary slip, works for both a generated slip and a preview row */
export function SlipView({ row, calc, company, month, onBack, actions }) {
  const fixed = row.salary_type === "fixed";
  const c = row.calc || calc;
  const [y, m] = month.split("-").map(Number);
  const last = new Date(y, m, 0).getDate();
  return (
    <div>
      <div className="toolbar no-print">
        <button className="btn" onClick={onBack}>← Back</button>
        <div>
          {actions}{" "}
          <button className="btn primary" onClick={() => printPage(`Salary slip ${row.name} ${monthLabel(month)}`)}>Print / Save PDF</button>
        </div>
      </div>
      <div className="card slip print-area">
        <div className="slip-head">
          <div className="brand big">{(company || "Paragon").toUpperCase()}</div>
          <div>Salary slip, {monthLabel(month)}</div>
          <div className="muted small">Period: 01/{String(m).padStart(2, "0")}/{y} to {last}/{String(m).padStart(2, "0")}/{y}
            {!row.generated && <b className="draft-mark"> · DRAFT (not generated yet)</b>}</div>
        </div>
        <table className="kv">
          <tbody>
            <tr><td>Employee</td><td><b>{row.name}</b></td><td>Code</td><td>{row.code || "—"}</td></tr>
            <tr><td>Designation</td><td>{row.designation || "—"}</td><td>Phone</td><td>{row.phone || "—"}</td></tr>
            <tr><td>Salary type</td><td>{fixed ? "Fixed monthly" : "Per day"}</td><td>Monthly salary</td><td>{inr(row.monthly_salary)}</td></tr>
          </tbody>
        </table>
        <table className="kv">
          <tbody>
            <tr><td>Present</td><td>{row.present}</td><td>Half days</td><td>{row.half_days}</td></tr>
            <tr><td>Absent</td><td>{row.absent}</td><td>Days worked</td><td><b>{row.days_worked}</b>{row.override != null && " (entered manually)"}</td></tr>
            {row.blank_days > 0 && <tr><td>Not marked</td><td>{row.blank_days} days{row.blank_as === "A" ? " (counted as absent)" : row.blank_as === "P" ? " (counted as present)" : row.generated ? " (left blank)" : " (choose when generating)"}</td><td></td><td></td></tr>}
          </tbody>
        </table>
        <table className="formula">
          <tbody>
            {fixed && <tr><td>Monthly salary</td><td>{inr(row.monthly_salary)}</td></tr>}
            {fixed && !!row.absent_deduction && <tr><td>Less: absent deduction ({row.deduct_days ?? row.absent} days)</td><td>− {inr(row.absent_deduction)}</td></tr>}
            <tr><td>Gross salary</td><td>{inr(row.gross)}</td></tr>
            {!!row.advance_deduction && <tr><td>Less: advance deduction</td><td>− {inr(row.advance_deduction)}</td></tr>}
            {!!row.round_off && <tr><td>Round off</td><td>{row.round_off > 0 ? "+ " : "− "}{inr(Math.abs(row.round_off))}</td></tr>}
          </tbody>
        </table>
        <div className="net">Net salary payable: <b>{inr(row.net)}</b></div>
        {row.paid_amount != null && <table className="formula"><tbody>
          <tr><td>Amount paid{row.pay_mode ? ` (${row.pay_mode}${row.pay_ref ? " · " + row.pay_ref : ""})` : ""}</td><td><b>{inr(row.paid_amount)}</b></td></tr>
        </tbody></table>}
        {(row.advance_outstanding > 0) && <div className="muted small r">Advance balance after this slip: {inr(row.advance_balance_after ?? (row.advance_outstanding - row.advance_deduction))}</div>}
        <div className="sign"><div>Employee signature</div><div>Authorised signatory</div></div>
      </div>
    </div>
  );
}
