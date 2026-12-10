export function formatDate(dateStr?: string): string {
  if (!dateStr) return '-';
  return new Date(dateStr).toLocaleDateString('en-US', { year:'numeric',month:'short',day:'numeric' });
}

export function formatDateTime(dateStr?: string): string {
  if (!dateStr) return '-';
  return new Date(dateStr).toLocaleString('en-US', { year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit' });
}

export function getMedalEmoji(position?: number): string {
  if (position === 1) return '🥇';
  if (position === 2) return '🥈';
  if (position === 3) return '🥉';
  return '';
}

export function getCertTypeLabel(type: string): string {
  const labels: Record<string, string> = {
    first: '1st Place', second: '2nd Place', third: '3rd Place',
    participation: 'Participation', special: 'Special Award'
  };
  return labels[type] || type;
}

export function exportToCSV(data: Record<string, any>[], filename: string) {
  if (!data.length) return;
  const keys = Object.keys(data[0]);
  const sanitize = (raw: any) => {
    const str = raw == null ? '' : String(raw);
    const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const csv = [keys.map(sanitize).join(','), ...data.map(row => keys.map(k => sanitize(row[k])).join(','))].join('\r\n');
  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}
