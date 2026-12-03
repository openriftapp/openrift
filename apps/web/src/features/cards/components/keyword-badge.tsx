import { Badge } from "@/components/ui/badge";

export function KeywordBadge({
  name,
  color,
  darkText,
}: {
  name: string;
  color?: string | null;
  darkText?: boolean;
}) {
  return (
    <Badge
      style={
        color ? { backgroundColor: color, color: darkText ? "#1a1a1a" : "#ffffff" } : undefined
      }
      variant={color ? "default" : "secondary"}
    >
      {name}
    </Badge>
  );
}
