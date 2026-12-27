import { api } from 'sdk';
import { visibleWidgetPoints } from '../lib/mapWidget.js';

export default async function (query) {
  if (!query?.id) return;
  if (query.data !== 'real' || query.chat?.type !== 'private' || query.chat.id !== query.from?.id) {
    await api.answerWidgetQuery({ widget_query_id: query.id, data: '{"p":[]}' });
    return;
  }
  try {
    const data = await visibleWidgetPoints(query.from.id);
    await api.answerWidgetQuery({ widget_query_id: query.id, data: JSON.stringify(data) });
  } catch (error) {
    console.error('Halo widget query failed', error);
    await api.answerWidgetQuery({ widget_query_id: query.id, data: '{"p":[]}' });
  }
}
