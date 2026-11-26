import { printingCodeParts } from "@openrift/shared/printing-label";
import { Fragment } from "react";

type CodedPrinting = Parameters<typeof printingCodeParts>[0];

export function PrintingCode({ printing }: { printing: CodedPrinting }) {
  return printingCodeParts(printing).map((part, index) => (
    <Fragment key={index === 0 ? "first" : "second"}>
      {index > 0 && <span className="text-muted-foreground font-normal">{" // "}</span>}
      <span className={part.own ? undefined : "text-muted-foreground font-normal"}>
        {part.code}
      </span>
    </Fragment>
  ));
}
