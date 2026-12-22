import { useState } from "react";
import { type BoughtCard } from "../../APIs/PurchaseRequestFirestore";

const mono = { fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" };
const headStyle = { fontSize: 12, fontWeight: 600, letterSpacing: "0.03em", color: "#212529", textTransform: "uppercase" as const };

// Hides all but the last 4 characters: *************CYX8
function maskNumber(code: string): string {
  if (code.length <= 4) return "*".repeat(code.length);
  return "*".repeat(code.length - 4) + code.slice(-4);
}

const CardRow = ({ card, faceValue }: { card: BoughtCard; faceValue: number }) => {
  const [revealed, setRevealed] = useState(false);
  return (
    <tr>
      <td style={{ width: 48 }}>
        <button
          type="button"
          className="btn btn-sm btn-link p-0 text-dark"
          onClick={() => setRevealed((r) => !r)}
          title={revealed ? "Hide card number" : "Show card number"}
          aria-label={revealed ? "Hide card number" : "Show card number"}
        >
          <i className={`bi ${revealed ? "bi-eye-slash" : "bi-eye"}`} style={{ fontSize: 18 }} aria-hidden="true" />
        </button>
      </td>
      <td>${faceValue}</td>
      <td>${card.pricePaid.toFixed(2)}</td>
      <td style={{ ...mono, wordBreak: "break-all" }}>{revealed ? card.code : maskNumber(card.code)}</td>
      <td style={mono}>{card.pin ? (revealed ? card.pin : "*".repeat(card.pin.length)) : "N/A"}</td>
    </tr>
  );
};

const PendingRow = ({ faceValue }: { faceValue: number }) => (
  <tr className="text-muted">
    <td style={{ width: 48 }}>
      <i className="bi bi-eye" style={{ fontSize: 18, opacity: 0.35 }} aria-hidden="true" />
    </td>
    <td>${faceValue}</td>
    <td>----</td>
    <td style={mono}>----</td>
    <td style={mono}>----</td>
  </tr>
);

interface OrderCardRowsProps {
  faceValue: number;
  quantity: number;
  cards: BoughtCard[]; // empty until the order is fulfilled
}

// One row per gift card in the order: the bought cards, or placeholders until then
const OrderCardRows = ({ faceValue, quantity, cards }: OrderCardRowsProps) => (
  <div style={{ border: "1px solid #e9ecef", borderRadius: 8, overflow: "hidden" }}>
    <table className="table align-middle mb-0" style={{ fontSize: 15 }}>
      <thead>
        <tr>
          <th style={{ width: 48 }} />
          <th style={headStyle}>Value</th>
          <th style={headStyle}>Price</th>
          <th style={headStyle}>Card number</th>
          <th style={headStyle}>PIN</th>
        </tr>
      </thead>
      <tbody style={{ "--bs-table-bg": "#f8f9fa" } as React.CSSProperties}>
        {cards.length > 0
          ? cards.map((card, i) => <CardRow key={i} card={card} faceValue={faceValue} />)
          : Array.from({ length: quantity }).map((_, i) => <PendingRow key={i} faceValue={faceValue} />)}
      </tbody>
    </table>
  </div>
);

export default OrderCardRows;
