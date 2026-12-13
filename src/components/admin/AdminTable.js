import { panelClass, tableHeadClass } from "@/components/ui/styles";

const TH = `px-5 py-3 ${tableHeadClass}`;

export default function AdminTable({ minWidth, head, children }) {
  return (
    <div className={`${panelClass} qp-scroll overflow-x-auto`}>
      <table className={`w-full text-left text-sm ${minWidth}`}>
        <thead className="border-b border-white/10 bg-white/[0.03]">
          <tr>
            {head.map((cell, index) => (
              <th key={cell || index} scope="col" className={TH}>
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-white/5">{children}</tbody>
      </table>
    </div>
  );
}
