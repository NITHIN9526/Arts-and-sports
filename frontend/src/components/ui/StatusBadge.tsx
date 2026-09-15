export function StatusBadge({ status }: { status: string }) {
  const classes: Record<string, string> = {
    upcoming: 'badge-blue', ongoing: 'badge-amber',
    completed: 'badge-green', cancelled: 'badge-red',
    registered: 'badge-blue', confirmed: 'badge-green',
    withdrawn: 'badge-red', active: 'badge-green', inactive: 'badge-red',
    withdrawal_pending: 'badge-amber', pending_group: 'badge-purple'
  };
  
  const labels: Record<string, string> = {
    withdrawal_pending: 'Withdrawal Requested',
    pending_group: '⏳ Awaiting Group'
  };
  
  return <span className={classes[status] || 'badge-gray'}>{labels[status] || status}</span>;
}
