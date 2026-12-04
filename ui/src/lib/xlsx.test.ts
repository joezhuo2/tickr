import { describe, expect, it } from "vitest";
import { columnName, crc32, escapeXml, serial, sheetName, sheetXml, xlsx } from "./xlsx";

function unzip(bytes: Uint8Array): Map<string, string> {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const dec = new TextDecoder();
  let end = bytes.length - 22;
  expect(v.getUint32(end, true)).toBe(0x06054b50);
  const count = v.getUint16(end + 10, true);
  let at = v.getUint32(end + 16, true);
  const out = new Map<string, string>();
  for (let i = 0; i < count; i++) {
    expect(v.getUint32(at, true)).toBe(0x02014b50);
    const crc = v.getUint32(at + 16, true);
    const size = v.getUint32(at + 24, true);
    const nameLen = v.getUint16(at + 28, true);
    const local = v.getUint32(at + 42, true);
    const name = dec.decode(bytes.subarray(at + 46, at + 46 + nameLen));
    expect(v.getUint32(local, true)).toBe(0x04034b50);
    expect(v.getUint16(local + 8, true)).toBe(0);
    expect(v.getUint32(local + 14, true)).toBe(crc);
    expect(v.getUint32(local + 18, true)).toBe(size);
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const data = bytes.subarray(start, start + size);
    expect(crc32(data)).toBe(crc);
    out.set(name, dec.decode(data));
    at += 46 + nameLen;
  }
  return out;
}

describe("xlsx writer", () => {
  it("computes CRC-32 like the standard", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });

  it("packs a stored zip whose entries and checksums read back", () => {
    const files = unzip(xlsx([{ name: "Summary", rows: [["Metric", "Value"]] }, { name: "Trades", rows: [["A"]] }], new Date(2026, 0, 2, 3, 4, 6)));
    expect([...files.keys()]).toEqual(["[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml"]);
    expect(files.get("xl/workbook.xml")).toContain('<sheet name="Trades" sheetId="2" r:id="rId2"/>');
    expect(files.get("xl/_rels/workbook.xml.rels")).toContain('Target="styles.xml"');
    expect(files.get("[Content_Types].xml")).toContain("/xl/worksheets/sheet2.xml");
    expect(files.get("xl/styles.xml")).toContain("<b/>");
  });

  it("writes strings inline, numbers and dates as real cells, with a frozen bold header and widths", () => {
    const when = new Date(Date.UTC(2026, 0, 2, 12));
    const xml = sheetXml({
      name: "Trades",
      widths: [18, 10],
      rows: [
        ["Entry", "Return", "Note"],
        [when, { v: 0.125, f: "pct" }, 'a<b & "c"'],
        [{ v: 7, f: "int" }, NaN, null],
      ],
    });
    expect(xml).toContain('<c r="A1" s="1" t="inlineStr"><is><t xml:space="preserve">Entry</t></is></c>');
    expect(xml).toContain(`<c r="A2" s="7"><v>${serial(when)}</v></c>`);
    expect(serial(when)).toBeCloseTo(46024.5, 9);
    expect(xml).toContain('<c r="B2" s="4"><v>0.125</v></c>');
    expect(xml).toContain("a&lt;b &amp; &quot;c&quot;");
    expect(xml).toContain('<c r="A3" s="2"><v>7</v></c>');
    expect(xml).not.toContain('r="B3"');
    expect(xml).toContain('<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>');
    expect(xml).toContain('<col min="2" max="2" width="10" customWidth="1"/>');
    expect(xml).toContain('<dimension ref="A1:C3"/>');
  });

  it("escapes XML and cleans sheet names", () => {
    expect(escapeXml("<&>'\"\u0001x")).toBe("&lt;&amp;&gt;&apos;&quot;x");
    expect(sheetName(`A[B]:C*D?E/F${String.fromCharCode(92)}G`)).toBe("A B  C D E F G");
    expect(sheetName("x".repeat(40))).toHaveLength(31);
    expect(sheetName("", [])).toBe("Sheet");
    expect(sheetName("Trades", ["trades"])).toBe("Trades 2");
    expect(columnName(0)).toBe("A");
    expect(columnName(26)).toBe("AA");
  });
});
