export function CategoryBadge({ name, color }: { name?: string; color?: string }) {
  if (!name) return null;
  const colorMap: Record<string, string> = {
    'Arts': 'badge-purple',
    'Sports': 'badge-green',
    'Track & Field': 'badge-amber',
  };
  return <span className={colorMap[name] || 'badge-gray'}>{name}</span>;
}
