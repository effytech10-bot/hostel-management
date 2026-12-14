import { Arimo, Felipa, Kalam, Tinos } from "next/font/google";
import { formatDate } from "@/lib/dates";
import { formatTaka } from "@/lib/money";
import "./money-receipt.css";

/** Fonts of the printed receipt book: Times-like title, Arial-like "RECEIPT", chancery labels, pen-like values. */
const serif = Tinos({
  subsets: ["latin"],
  weight: ["400", "700"],
  style: ["normal", "italic"],
  variable: "--rc-serif",
});
const sans = Arimo({ subsets: ["latin"], weight: ["400", "700"], style: ["normal", "italic"], variable: "--rc-sans" });
const script = Felipa({ subsets: ["latin"], weight: "400", variable: "--rc-script" });
const hand = Kalam({ subsets: ["latin"], weight: ["400", "700"], variable: "--rc-hand" });

/** The letterhead printed on the hostel's receipt book. */
const LETTERHEAD = {
  title: "Rangdhanu Chatrabash",
  tagline: "A Safe Home for Notredamians",
  address: "187,178, 175, 178/A, Arambag, Motijheel, Dhaka. Ph: 01867271100",
};

export type MoneyReceiptData = {
  orgName: string;
  receiptNo: string;
  date: string;
  name: string;
  buildingNo: string;
  roomNo: string;
  month: string;
  rentPaisa: number;
  mealPaisa: number;
  /** Pre. meal balance printed on the token (+ the student owed, − the student had money back). */
  preMealPaisa: number;
  tokenId: string;
  amountPaisa: number;
  duePaisa: number;
  advancePaisa: number;
  servicePaisa: number;
  receivedBy: string;
  voided: boolean;
};

/** Empty box when there is nothing, like an unfilled box on paper. */
const money = (paisa: number) => (paisa === 0 ? "" : formatTaka(paisa, { symbol: false }));

function Fill({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <>
      <span className="mr-label">{label}</span>
      <span className={`mr-fill ${className ?? ""}`}>
        <span>{value}</span>
      </span>
    </>
  );
}

function Box({
  label,
  value,
  style,
  small,
}: {
  label: string;
  value: string;
  style?: React.CSSProperties;
  /** Long values (the token ID) are written smaller to fit the box. */
  small?: boolean;
}) {
  return (
    <div className="mr-box" style={style}>
      <b>{label}</b>
      <span style={small ? { fontSize: "1.55cqw" } : undefined}>{value}</span>
    </div>
  );
}

/**
 * The hostel's paper money receipt, drawn like the receipt book: one slip is the width of an A4 page and one
 * third of its height. Boxes: Rent, Meal, Pmb, Total M.b, L.Num, Amount, Due Amount, Adv., Service C.
 * Values are written in "pen" blue; the name of whoever saved the payment goes above "Received by".
 */
export function MoneyReceipt({ r }: { r: MoneyReceiptData }) {
  return (
    <div className={`mr-wrap ${serif.variable} ${sans.variable} ${script.variable} ${hand.variable}`}>
      <article className="mr" aria-label={`Money receipt ${r.receiptNo}`}>
        <header className="mr-head">
          <div className="mr-brand">
            <div className="mr-title">{LETTERHEAD.title}</div>
            <div className="mr-tag">{LETTERHEAD.tagline}</div>
            <div className="mr-addr">{LETTERHEAD.address}</div>
          </div>
          <div className="mr-no" title={r.receiptNo}>
            {r.receiptNo.replace(/^\D+/, "")}
          </div>
          <div className="mr-mark">
            <div className="mr-money">MONEY</div>
            <div className="mr-receipt">RECEIPT</div>
          </div>
        </header>

        <div className="mr-row mr-date">
          <Fill label="Date" value={formatDate(r.date)} />
        </div>
        <div className="mr-row mr-name">
          <Fill label="Name :" value={r.name} />
        </div>
        <div className="mr-row mr-bld">
          <Fill label="Building No. :" value={r.buildingNo} />
          <Fill label="Room No.:" value={r.roomNo} />
          <Fill label="Month :" value={r.month} />
        </div>

        <div className="mr-row mr-cat">
          <span className="mr-label">Payment Category</span>
          <div className="mr-boxes">
            <Box label="Rent" value={money(r.rentPaisa)} />
            <Box label="Meal" value={money(r.mealPaisa)} />
            <Box label="Pmb" value={money(r.preMealPaisa)} />
            <Box label="Total M.b" value={money(r.mealPaisa)} />
            <Box label="L.Num" value={r.tokenId} small />
          </div>
        </div>

        <div className="mr-row mr-amt">
          <span className="mr-label">Amount</span>
          <span className="mr-plain" style={{ width: "17%" }}>
            {formatTaka(r.amountPaisa, { symbol: false })}
          </span>
          <span className="mr-label">Due Amount</span>
          <span className="mr-plain" style={{ width: "17%" }}>
            {formatTaka(r.duePaisa, { symbol: false })}
          </span>
          <Box label="Adv." value={money(r.advancePaisa)} style={{ width: "18%" }} />
          <Box label="Service C." value={money(r.servicePaisa)} style={{ width: "22%" }} />
        </div>

        <footer className="mr-foot">
          <div className="mr-sign" style={{ width: "20%" }}>
            Student&apos;s Sign.
          </div>
          <div className="mr-sign" style={{ width: "20%" }}>
            <i>{r.receivedBy}</i>
            Received by
          </div>
        </footer>

        {r.voided && (
          <div className="mr-void">
            <span>VOID</span>
          </div>
        )}
      </article>
    </div>
  );
}
