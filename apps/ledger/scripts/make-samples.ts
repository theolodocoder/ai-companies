// Renders the fictional sample invoices and receipts in public/samples with headless Chrome.
// Usage: node scripts/make-samples.ts   (macOS: uses Google Chrome and sips)
// Renders the headline samples in public/samples and the booked history in samples/history.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { CLIENTS, HISTORY, totals } from "../lib/history.ts";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const out = new URL("../public/samples/", import.meta.url).pathname;
const tmp = new URL("../.samples-tmp/", import.meta.url).pathname;
mkdirSync(out, { recursive: true });
mkdirSync(tmp, { recursive: true });

const money = (n: number, cur = "$") => `${cur}${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
let BILL_TO = `<b>Greenleaf Family Dental</b><br>Attn: Accounts Payable<br>1180 Alder Street, Suite 200<br>Portland, OR 97205`;

function invoice({ stamp = "",  vendor, vendorLines, accent, number, date, due, terms, lines, taxLabel, taxRate, printedSubtotal, cur = "$", footer = "", font = "Helvetica, Arial, sans-serif", dateLabel = "Invoice date", extraStyle = "" }: any) {
  const sub = lines.reduce((s: number, l: [string, number, number]) => s + l[1] * l[2], 0);
  const shownSub = printedSubtotal ?? sub;
  const tax = Math.round(shownSub * taxRate * 100) / 100;
  const total = shownSub + tax;
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  @page { size: Letter; margin: 0 }
  body { font-family: ${font}; color: #222; margin: 0; padding: 56px 60px; font-size: 13px; ${extraStyle} }
  .head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid ${accent}; padding-bottom: 18px; }
  .v { font-size: 24px; font-weight: 700; color: ${accent}; }
  .vl { color: #555; line-height: 1.5; margin-top: 6px; }
  h1 { margin: 0; font-size: 30px; letter-spacing: 2px; color: #333; text-align: right; }
  .meta { margin-top: 8px; text-align: right; line-height: 1.7; }
  .row { display: flex; justify-content: space-between; margin: 28px 0; }
  .lbl { font-size: 11px; color: #777; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 4px; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; }
  th { text-align: left; background: ${accent}; color: #fff; padding: 8px 10px; font-size: 12px; }
  td { padding: 9px 10px; border-bottom: 1px solid #e3e3e3; }
  .r { text-align: right; }
  .tot { width: 300px; margin-left: auto; margin-top: 16px; }
  .tot div { display: flex; justify-content: space-between; padding: 5px 10px; }
  .tot .g { font-weight: 700; font-size: 16px; border-top: 2px solid #333; margin-top: 4px; padding-top: 8px; }
  .foot { margin-top: 48px; color: #666; line-height: 1.6; font-size: 12px; }
  </style></head><body>
  <div class="head"><div><div class="v">${vendor}</div><div class="vl">${vendorLines}</div></div>
  <div><h1>INVOICE</h1><div class="meta">Invoice no. <b>${number}</b><br>${dateLabel}: ${date}${due ? `<br>Due date: ${due}` : ""}${terms ? `<br>Terms: ${terms}` : ""}</div></div></div>
  <div class="row"><div><div class="lbl">Bill to</div>${BILL_TO}</div></div>
  <table><tr><th>Description</th><th class="r">Qty</th><th class="r">Unit price</th><th class="r">Amount</th></tr>
  ${lines.map(([d, q, p]: [string, number, number]) => `<tr><td>${d}</td><td class="r">${q}</td><td class="r">${money(p, cur)}</td><td class="r">${money(q * p, cur)}</td></tr>`).join("")}
  </table>
  <div class="tot"><div><span>Subtotal</span><span>${money(shownSub, cur)}</span></div>
  <div><span>${taxLabel}</span><span>${money(tax, cur)}</span></div>
  <div class="g"><span>Total due</span><span>${money(total, cur)}</span></div></div>
  <div class="foot">${footer}</div>${stamp ? `<div style="position:fixed;top:230px;right:70px;transform:rotate(-12deg);border:4px solid #b91c1c;color:#b91c1c;font:700 30px Helvetica;padding:6px 16px;opacity:.75">${stamp}</div>` : ""}</body></html>`;
}

function receipt({ title, lines, extra, width = 330, tilt = 0, faded = false }: any) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  html, body { margin: 0; background: #6f6a63; }
  .wrap { padding: 40px; display: flex; justify-content: center; }
  .r { width: ${width}px; background: #fbfaf6; padding: 26px 22px 34px; font-family: "Courier New", monospace; font-size: 14px; color: ${faded ? "#6d6d6d" : "#1f1f1f"};
       transform: rotate(${tilt}deg); box-shadow: 0 10px 30px rgba(0,0,0,.35); line-height: 1.45; ${faded ? "filter: contrast(.8) blur(.3px);" : ""} }
  .c { text-align: center; } .b { font-weight: 700; } .l { display: flex; justify-content: space-between; } hr { border: 0; border-top: 1px dashed #999; margin: 10px 0; }
  </style></head><body><div class="wrap"><div class="r">${title}<hr>${lines}<hr>${extra}</div></div></body></html>`;
}

const docs: any[] = [
  {
    file: "brightline-office-supply-INV-20931.pdf",
    html: invoice({
      vendor: "Brightline Office Supply", accent: "#1d4e89",
      vendorLines: "4410 Commerce Way, Tacoma, WA 98409<br>billing@brightlineoffice.example<br>Tax ID 91-4827713",
      number: "INV-20931", date: "November 12, 2026", due: "December 12, 2026", terms: "Net 30",
      lines: [["Copy paper, letter, 10-ream case", 3, 54.99], ["Nitrile exam gloves, medium, box of 200", 12, 18.5], ["Toner cartridge, HP 58X compatible", 2, 89.0], ["Sticky notes, 3x3, 24-pack", 1, 21.75]],
      taxLabel: "Sales tax (7%)", taxRate: 0.07,
      footer: "Thank you for your business. Please include the invoice number with your payment.<br>Pay online at brightlineoffice.example/pay or by ACH to the account on file.",
    }),
  },
  {
    file: "cloudvane-INV-CV-88412.pdf",
    html: invoice({
      vendor: "Cloudvane Software", accent: "#6b3fa0",
      vendorLines: "Cloudvane Software Inc.<br>500 Mission Row, Floor 7, San Francisco, CA 94105",
      number: "CV-88412", date: "November 3, 2026", due: "November 3, 2026", terms: "Due on receipt, paid by card ending 4417",
      lines: [["Cloudvane Scheduling, Practice plan, annual (Nov 3, 2026 to Nov 2, 2027)", 1, 1188.0], ["Additional provider seats, annual", 3, 144.0], ["SMS reminder pack, 5,000 messages", 1, 60.0]],
      taxLabel: "Tax (0%)", taxRate: 0,
      footer: "This invoice has been paid in full. Questions? support@cloudvane.example",
    }),
  },
  {
    file: "maple-rowe-plumbing-1187.pdf",
    html: invoice({
      vendor: "Maple &amp; Rowe Plumbing", accent: "#2f6b3a", font: "Georgia, serif",
      vendorLines: "Licensed and bonded, CCB #208114<br>2207 SE Division St, Portland, OR 97202<br>(503) 555-0167",
      number: "1187", date: "11/18/2026", due: "12/02/2026", terms: "Net 14",
      lines: [["Emergency call-out, after hours", 1, 185.0], ["Replace sterilizer room drain trap and supply lines", 1, 640.0], ["Labor, 3 hrs @ $125", 3, 125.0], ["Parts and fittings", 1, 84.0]],
      printedSubtotal: 1248.0,
      taxLabel: "Tax", taxRate: 0,
      footer: "Thank you. 2% fee on card payments. Checks payable to Maple &amp; Rowe Plumbing LLC.",
    }),
  },
  {
    file: "nordlicht-design-RE-2026-0418.pdf",
    html: invoice({
      vendor: "Nordlicht Design GmbH", accent: "#0f766e",
      vendorLines: "Schanzenstraße 41, 20357 Hamburg, Germany<br>USt-IdNr. DE318845210",
      number: "RE-2026-0418", date: "14.11.2026", dateLabel: "Rechnungsdatum (invoice date)", due: "28.11.2026", terms: "14 days",
      lines: [["Brand refresh: logo and colour system", 1, 2400.0], ["Patient brochure design, 8 pages", 1, 950.0], ["Revisions, hourly", 4, 85.0]],
      taxLabel: "VAT 19%", taxRate: 0.19, cur: "€",
      footer: "Bank: Hanseatic Commerzbank, IBAN DE12 2004 0000 0123 4567 89, BIC COBADEFFXXX.<br>Please state the invoice number as payment reference.",
    }),
  },
  {
    file: "harbor-street-cafe-receipt.png", width: 560, height: 540,
    html: receipt({
      tilt: -2,
      title: `<div class="c b" style="font-size:17px">HARBOR STREET CAFE</div><div class="c">312 NW Harbor St, Portland OR<br>(503) 555-0123</div><div class="c" style="margin-top:6px">11/20/2026 12:41 PM<br>Server: Alyssa  Table 9  Guests 4</div>`,
      lines: [["2 Turkey club", 29.0], ["1 Harvest salad", 13.5], ["1 Soup of the day", 8.75], ["4 Iced tea", 14.0], ["1 Lemon tart", 6.5]].map(([d, p]) => `<div class="l"><span>${d}</span><span>${Number(p).toFixed(2)}</span></div>`).join(""),
      extra: `<div class="l"><span>Subtotal</span><span>71.75</span></div><div class="l"><span>Tax</span><span>0.00</span></div><div class="l"><span>Tip</span><span>13.00</span></div><div class="l b" style="font-size:16px"><span>TOTAL</span><span>84.75</span></div><div class="l"><span>VISA ****4417</span><span>84.75</span></div><div class="c" style="margin-top:10px">Thank you! Team lunch</div>`,
    }),
  },
  {
    file: "metro-cab-receipt.png", width: 480, height: 470,
    html: receipt({
      tilt: 1.5, faded: true, width: 300,
      title: `<div class="c b">METRO CAB CO.</div><div class="c">Cab #2241  Driver ID 88130</div><div class="c">11/21/2026  07:52</div>`,
      lines: `<div class="l"><span>From</span><span>PDX Airport</span></div><div class="l"><span>To</span><span>1180 Alder St</span></div><div class="l"><span>Miles</span><span>11.4</span></div><div class="l"><span>Fare</span><span>38.60</span></div><div class="l"><span>Airport fee</span><span>3.00</span></div>`,
      extra: `<div class="l"><span>Tip</span><span>7.00</span></div><div class="l b"><span>TOTAL</span><span>48.60</span></div><div class="c">PAID CARD</div>`,
    }),
  },
  {
    file: "coastline-dental-supply-scan.jpg", width: 900, height: 760,
    html: invoice({
      vendor: "COASTLINE DENTAL SUPPLY", accent: "#444",
      vendorLines: "88 Wharf Road, Astoria, OR 97103<br>Phone (503) 555-0190",
      number: "CDS-55102", date: "Nov 16, 2026", due: "", terms: "",
      lines: [["Prophy paste, mint, 200 cups", 2, 42.0], ["Saliva ejectors, 1,000 ct", 1, 31.5], ["Disposable bibs, 500 ct", 2, 27.9], ["Fluoride varnish, 50 unit doses", 1, 96.0]],
      taxLabel: "Tax", taxRate: 0,
      footer: `<span style="font-family:'Comic Sans MS',cursive;font-size:18px;color:#1a3a8a;transform:rotate(-4deg);display:inline-block">Rec'd 11/17 - OK to pay - D.</span>`,
      extraStyle: "filter: grayscale(1) contrast(.85) brightness(1.04); transform: rotate(1.2deg); transform-origin: top left;",
    }),
  },
];

const fmtDate = (s: string) => new Date(`${s}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
// The duplicate: Coastline re-sends an invoice that was already booked.
const dupe = HISTORY.find((h) => h.number === "CDS-55021")!;
docs.push({
  file: "coastline-dental-supply-CDS-55021-resent.pdf",
  html: invoice({ vendor: "COASTLINE DENTAL SUPPLY", accent: "#444", vendorLines: `${dupe.vendorLines}<br>Phone (503) 555-0190`, number: dupe.number, date: fmtDate(dupe.date), due: fmtDate(dupe.due!), terms: "Net 30", lines: dupe.lines, taxLabel: "Tax", taxRate: 0, footer: "Second notice. Please remit.", stamp: "COPY" }),
});

const out2 = new URL("../samples/history/", import.meta.url).pathname;
mkdirSync(out2, { recursive: true });
for (const h of HISTORY) {
  const c = CLIENTS[h.client];
  BILL_TO = `<b>${c.name}</b><br>Attn: Accounts Payable<br>${c.billTo}`;
  const t = totals(h);
  const html =
    h.type === "invoice"
      ? invoice({ vendor: h.vendor, accent: h.accent, vendorLines: h.vendorLines, number: h.number, date: fmtDate(h.date), due: h.due ? fmtDate(h.due) : "", terms: h.due ? "" : "Paid at booking", lines: h.lines, taxLabel: h.taxRate ? `Sales tax (${(h.taxRate * 100).toFixed(2).replace(/\.?0+$/, "")}%)` : "Tax", taxRate: h.taxRate, footer: h.paid === "Unpaid" ? "Please remit by the due date. Thank you for your business." : `Paid by ${h.paid}. Thank you for your business.` })
      : receipt({
          tilt: (h.file.length % 5) - 2,
          title: `<div class="c b" style="font-size:16px">${h.vendor.toUpperCase()}</div><div class="c">${h.vendorLines}</div><div class="c">${new Date(`${h.date}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC" })}</div>`,
          lines: h.lines.map((l) => `<div class="l"><span>${l[0]}</span><span>${l[2].toFixed(2)}</span></div>`).join(""),
          extra: `<div class="l"><span>Subtotal</span><span>${t.subtotal.toFixed(2)}</span></div><div class="l"><span>Tip</span><span>${(h.tip ?? 0).toFixed(2)}</span></div><div class="l b"><span>TOTAL</span><span>${t.total.toFixed(2)}</span></div><div class="c">${h.paid.toUpperCase()}</div>`,
        });
  docs.push({ file: h.file, html, dir: out2, width: 480, height: 470 });
}

for (const d of docs) {
  const html = `${tmp}${d.file}.html`;
  writeFileSync(html, d.html);
  const target = `${d.dir ?? out}${d.file}`;
  if (d.file.endsWith(".pdf")) {
    execFileSync(CHROME, ["--headless=new", "--disable-gpu", "--no-pdf-header-footer", `--print-to-pdf=${target}`, `file://${html}`], { stdio: "ignore" });
  } else {
    const png = d.file.endsWith(".jpg") ? `${tmp}${d.file}.png` : target;
    execFileSync(CHROME, ["--headless=new", "--disable-gpu", "--hide-scrollbars", `--window-size=${d.width},${d.height}`, `--screenshot=${png}`, `file://${html}`], { stdio: "ignore" });
    if (d.file.endsWith(".jpg")) execFileSync("sips", ["-s", "format", "jpeg", "-s", "formatOptions", "62", png, "--out", target], { stdio: "ignore" });
  }
  console.log("wrote", d.file);
}
rmSync(tmp, { recursive: true, force: true });
