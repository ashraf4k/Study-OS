const { onDocumentUpdated } = require('firebase-functions/v2/firestore');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldPath } = require('firebase-admin/firestore');
const { getMessaging } = require('firebase-admin/messaging');

initializeApp();
const db = getFirestore();

exports.notifyRoomSessionStarted = onDocumentUpdated('rooms/{roomId}', async event => {
  const before = event.data?.before?.data();
  const after = event.data?.after?.data();
  if (!before || !after || !after.endsAt || after.endsAt <= Date.now()) return;
  // Only notify when the owner starts or extends a future session.
  if (after.endsAt <= (before.endsAt || 0)) return;

  const members = await db.collection(`rooms/${event.params.roomId}/members`).get();
  const uids = members.docs.map(d => d.id).filter(Boolean);
  if (!uids.length) return;

  const tokenDocs = await db.collection('users').where(FieldPath.documentId(), 'in', uids.slice(0, 30)).get();
  const tokenRefs = [];
  for (const user of tokenDocs.docs) {
    const tokens = await user.ref.collection('notificationTokens').get();
    tokens.docs.forEach(token => {
      const value = token.data().token;
      if (typeof value === 'string' && value) tokenRefs.push({ ref: token.ref, token: value });
    });
  }
  if (!tokenRefs.length) return;

  const response = await getMessaging().sendEachForMulticast({
    tokens: tokenRefs.map(x => x.token),
    notification: {
      title: 'بدأت جلسة مذاكرة جماعية',
      body: `${after.name || 'غرفة مذاكرة'} · انضم الآن إلى الجلسة`,
    },
    data: {
      type: 'room-session-started',
      roomId: event.params.roomId,
      endsAt: String(after.endsAt),
    },
    webpush: {
      fcmOptions: { link: `/index.html?room=${event.params.roomId}` },
      notification: { icon: '/icon-192.png', badge: '/icon-192.png', tag: `room-${event.params.roomId}` },
    },
  });

  const stale = [];
  response.responses.forEach((r, i) => {
    if (!r.success && ['messaging/registration-token-not-registered', 'messaging/invalid-registration-token'].includes(r.error?.code)) {
      stale.push(tokenRefs[i].ref.delete());
    }
  });
  await Promise.all(stale);
});
