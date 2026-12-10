import api from './api';
import { Event, Registration } from '../types';
import { exportEventRosterToPDF, EventRosterExportItem, EventRosterPDFOptions } from './exportUtils';

const EVENT_ID_BATCH_SIZE = 100;
const PAGE_LIMIT = 10000;

export async function fetchAllPaginated<T = any>(
  endpoint: string,
  params: Record<string, any> = {}
): Promise<T[]> {
  const allRows: T[] = [];
  let page = 1;

  while (true) {
    const res = await api.get(endpoint, {
      params: { ...params, page, limit: PAGE_LIMIT },
    });
    const payload = res.data;
    const rows: T[] = Array.isArray(payload?.data)
      ? payload.data
      : Array.isArray(payload)
        ? payload
        : [];
    allRows.push(...rows);

    const total = typeof payload?.total === 'number' ? payload.total : rows.length;
    if (allRows.length >= total || rows.length === 0) {
      break;
    }
    page += 1;
  }

  return allRows;
}

export async function fetchAllRegistrations(params: Record<string, any>): Promise<Registration[]> {
  return fetchAllPaginated<Registration>('/registrations', params);
}

export async function fetchCompleteEventRosters(targetEvents: Event[]): Promise<EventRosterExportItem[]> {
  if (targetEvents.length === 0) return [];

  if (targetEvents.length === 1) {
    const event = targetEvents[0];
    const res = await api.get(`/registrations/event/${event.id}`);
    if (!Array.isArray(res.data)) {
      throw new Error('Unexpected response while fetching event participants');
    }
    const participants = (res.data as Registration[]).filter(
      (r) =>
        r.event_id === event.id &&
        !['withdrawn', 'cancelled'].includes(r.status) &&
        r.group_status !== 'cancelled'
    );
    return [{ event, participants }];
  }

  const eventIds = Array.from(new Set(targetEvents.map((e) => e.id)));
  const regsByEvent = new Map<number, Registration[]>();
  for (const id of eventIds) {
    regsByEvent.set(id, []);
  }

  for (let i = 0; i < eventIds.length; i += EVENT_ID_BATCH_SIZE) {
    const batch = eventIds.slice(i, i + EVENT_ID_BATCH_SIZE);
    const rows = await fetchAllRegistrations({ event_ids: batch.join(',') });
    for (const row of rows) {
      if (['withdrawn', 'cancelled'].includes(row.status) || row.group_status === 'cancelled') continue;
      const list = regsByEvent.get(row.event_id);
      if (list) list.push(row);
    }
  }

  return targetEvents.map((event) => ({
    event,
    participants: regsByEvent.get(event.id) || [],
  }));
}

export async function downloadEventRostersPDF(
  targetEvents: Event[],
  options: EventRosterPDFOptions = {}
): Promise<void> {
  const rosters = await fetchCompleteEventRosters(targetEvents);
  exportEventRosterToPDF(rosters, options);
}
