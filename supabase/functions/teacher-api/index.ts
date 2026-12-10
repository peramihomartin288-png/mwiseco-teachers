import "jsr:@supabase/functions-js/edge-runtime.d.ts"
import webpush from "npm:web-push@3.6.7"

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? ""
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
const SESSION_MS = 8 * 60 * 60 * 1000
const PIN_ITERATIONS_MIN = 100000
const PIN_ITERATIONS_MAX = 1000000
const DEFAULT_ITERATIONS = 310000
const VAPID_SUBJECT = (Deno.env.get("VAPID_SUBJECT") ?? "").replace(/^mailto:\s*</, "mailto:").replace(/>$/, "")
const VAPID_PUBLIC_KEY = Deno.env.get("VAPID_PUBLIC_KEY") ?? ""
const VAPID_PRIVATE_KEY = Deno.env.get("VAPID_PRIVATE_KEY") ?? ""
const SECRETARY_EMAIL = "mwishowashambasec07@gmail.com"
const encoder = new TextEncoder()

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-teacher-session",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
  })

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")
}

function fromHex(value: string): Uint8Array {
  if (!/^(?:[a-f0-9]{2})+$/i.test(value)) throw new Error("Invalid encoded value")
  return new Uint8Array(value.match(/.{2}/g)!.map((x) => parseInt(x, 16)))
}

async function sha256(value: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))))
}

function safeEqual(a: string, b: string): boolean {
  const left = encoder.encode(a)
  const right = encoder.encode(b)
  let diff = left.length ^ right.length
  const length = Math.max(left.length, right.length)
  for (let i = 0; i < length; i++) diff |= (left[i] ?? 0) ^ (right[i] ?? 0)
  return diff === 0
}

async function derivePinHash(pin: string, salt: Uint8Array, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(pin), "PBKDF2", false, ["deriveBits"])
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: new Uint8Array(salt).buffer as ArrayBuffer, iterations, hash: "SHA-256" },
    key,
    256,
  )
  return hex(new Uint8Array(bits))
}

function serviceHeaders(extra: Record<string, string> = {}) {
  return { apikey: SERVICE_KEY, Authorization: "Bearer " + SERVICE_KEY, ...extra }
}

async function db(path: string, init: RequestInit = {}): Promise<Response> {
  if (!SUPABASE_URL || !SERVICE_KEY) throw new Error("Server credentials are not configured")
  const headers = new Headers(serviceHeaders())
  new Headers(init.headers).forEach((value, key) => headers.set(key, value))
  return await fetch(SUPABASE_URL + "/rest/v1/" + path, { ...init, headers })
}

async function rows(path: string): Promise<any[]> {
  const response = await db(path)
  if (!response.ok) {
    console.error("Teacher API database read failed", response.status, (await response.text()).slice(0, 300))
    throw new Error("Database read failed")
  }
  return await response.json()
}

async function write(path: string, method: string, body?: unknown, prefer = "return=minimal"): Promise<any> {
  const response = await db(path, {
    method,
    headers: { "Content-Type": "application/json", Prefer: prefer },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!response.ok) {
    console.error("Teacher API database write failed", method, response.status, (await response.text()).slice(0, 300))
    throw new Error("Database write failed")
  }
  if (response.status === 204) return null
  const text = await response.text()
  return text ? JSON.parse(text) : null
}

async function recordFailedLogin(ipHash: string) {
  await write("teacher_login_attempts", "POST", { ip_hash: ipHash })
}

async function checkRateLimit(ipHash: string): Promise<boolean> {
  const cutoff = new Date(Date.now() - 15 * 60 * 1000).toISOString()
  const oldCutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
  await db("teacher_login_attempts?attempted_at=lt." + encodeURIComponent(oldCutoff), { method: "DELETE" })
  const query = new URLSearchParams({
    select: "id",
    ip_hash: "eq." + ipHash,
    attempted_at: "gte." + cutoff,
    limit: "8",
  })
  const attempts = await rows("teacher_login_attempts?" + query.toString())
  return attempts.length < 8
}

async function handleLogin(body: Record<string, unknown>, req: Request): Promise<Response> {
  const pin = typeof body.pin === "string" ? body.pin : ""
  if (!/^\d{4}$/.test(pin)) return json({ error: "PIN lazima iwe na tarakimu nne." }, 400)

  const ip = (req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for") || "unknown").split(",")[0].trim()
  const ipHash = await sha256(ip)
  if (!await checkRateLimit(ipHash)) {
    return json({ error: "Majaribio mengi ya PIN. Subiri dakika 15 kisha ujaribu tena." }, 429)
  }

  const credentials = await rows(
    "teacher_credentials?select=profile_id,pin_salt,pin_hash,iterations&is_active=eq.true",
  )
  const matches: string[] = []
  for (const credential of credentials) {
    const iterations = Number(credential.iterations ?? DEFAULT_ITERATIONS)
    if (iterations < PIN_ITERATIONS_MIN || iterations > PIN_ITERATIONS_MAX) continue
    try {
      const calculated = await derivePinHash(pin, fromHex(String(credential.pin_salt)), iterations)
      if (safeEqual(calculated, String(credential.pin_hash))) matches.push(String(credential.profile_id))
    } catch {
      // Malformed credential rows are ignored; no secret data is returned to the caller.
    }
  }

  if (matches.length !== 1) {
    await recordFailedLogin(ipHash)
    return json({ error: "PIN si sahihi." }, 401)
  }

  const profileQuery = new URLSearchParams({
    select: "id,full_name,role,subject,forms,bio,image_url",
    id: "eq." + matches[0],
    limit: "1",
  })
  const profile = (await rows("profiles?" + profileQuery.toString()))[0]
  if (!profile) {
    await recordFailedLogin(ipHash)
    return json({ error: "PIN si sahihi." }, 401)
  }

  await db("teacher_login_attempts?ip_hash=eq." + ipHash, { method: "DELETE" })
  const token = hex(crypto.getRandomValues(new Uint8Array(32)))
  const tokenHash = await sha256(token)
  const expiresAt = new Date(Date.now() + SESSION_MS).toISOString()
  await write("teacher_sessions", "POST", {
    token_hash: tokenHash,
    profile_id: profile.id,
    expires_at: expiresAt,
  })
  return json({ token, teacher: profile, expiresAt })
}

async function getSession(token: string, renew = true): Promise<{ profileId: string; expiresAt: string } | null> {
  if (!/^[a-f0-9]{64}$/i.test(token)) return null
  const tokenHash = await sha256(token)
  const now = new Date()
  const query = new URLSearchParams({
    select: "profile_id,expires_at",
    token_hash: "eq." + tokenHash,
    expires_at: "gt." + now.toISOString(),
    limit: "1",
  })
  const session = (await rows("teacher_sessions?" + query.toString()))[0]
  if (!session) return null

  const expiresAt = new Date(Date.now() + SESSION_MS).toISOString()
  if (renew) {
    await write(
      "teacher_sessions?token_hash=eq." + tokenHash + "&expires_at=gt." + encodeURIComponent(now.toISOString()),
      "PATCH",
      { last_seen_at: now.toISOString(), expires_at: expiresAt },
    )
  }
  return { profileId: String(session.profile_id), expiresAt }
}

function inFilter(values: string[]): string {
  return "in.(" + values.map((value) => encodeURIComponent(value)).join(",") + ")"
}


type PushDeliveryResult = {
  configured: boolean
  subscriptions: number
  sent: number
  failed: number
  expired: number
}

function vapidConfigurationIsValid(): boolean {
  if (!VAPID_SUBJECT || !VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) return false
  try {
    webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY)
    return true
  } catch {
    return false
  }
}

async function sendPush(ownerType: "teacher" | "secretary", payload: Record<string, unknown>, profileId?: string): Promise<PushDeliveryResult> {
  if (!vapidConfigurationIsValid()) return { configured: false, subscriptions: 0, sent: 0, failed: 0, expired: 0 }
  const filters = ownerType === "teacher"
    ? "owner_type=eq.teacher&owner_profile_id=eq." + encodeURIComponent(profileId ?? "")
    : "owner_type=eq.secretary&owner_email=eq." + encodeURIComponent(SECRETARY_EMAIL)
  let subscriptions: any[]
  try {
    subscriptions = await rows("staff_push_subscriptions?select=id,endpoint,p256dh,auth&" + filters)
  } catch {
    console.error("Staff push subscription lookup failed")
    return { configured: true, subscriptions: 0, sent: 0, failed: 1, expired: 0 }
  }
  const outcomes = await Promise.all(subscriptions.map(async (item) => {
    try {
      await webpush.sendNotification(
        { endpoint: item.endpoint, keys: { p256dh: item.p256dh, auth: item.auth } },
        JSON.stringify(payload),
      )
      return "sent"
    } catch (error) {
      const status = Number((error as { statusCode?: number })?.statusCode ?? 0)
      if (status === 404 || status === 410) {
        try { await db("staff_push_subscriptions?id=eq." + encodeURIComponent(item.id), { method: "DELETE" }) } catch { /* stale endpoint cleanup is best effort */ }
        return "expired"
      }
      console.error("Staff push delivery failed", status)
      return "failed"
    }
  }))
  return {
    configured: true,
    subscriptions: subscriptions.length,
    sent: outcomes.filter((item) => item === "sent").length,
    failed: outcomes.filter((item) => item === "failed").length,
    expired: outcomes.filter((item) => item === "expired").length,
  }
}

async function broadcastRealtime(messages: Array<{ topic: string; event: string; payload: Record<string, unknown> }>): Promise<void> {
  if (!SUPABASE_URL || !SERVICE_KEY || !messages.length) return
  try {
    const response = await fetch(SUPABASE_URL.replace(/\/$/, "") + "/realtime/v1/api/broadcast", {
      method: "POST",
      headers: serviceHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ messages }),
    })
    if (!response.ok) {
      console.error("Chat realtime broadcast failed", response.status, (await response.text()).slice(0, 300))
    }
  } catch (error) {
    console.error("Chat realtime broadcast request failed", error)
  }
}

async function broadcastChatUpdate(conversationId: string, messageId: string, recipientIds?: string[]): Promise<void> {
  let ids = recipientIds
  if (!ids) {
    const participants = await rows(
      "chat_participants?select=profile_id&conversation_id=eq." + encodeURIComponent(conversationId),
    )
    ids = participants.map((item) => String(item.profile_id))
  }
  const payload = { conversationId, messageId }
  const messages = [
    { topic: "teacher-chat:" + conversationId, event: "chat_update", payload },
    ...ids.map((id) => ({
      topic: "teacher-inbox:" + id,
      event: "chat_update",
      payload,
    })),
  ]
  await broadcastRealtime(messages)
}

async function handlePushTest(profileId: string): Promise<Response> {
  const result = await sendPush("teacher", {
    title: "MWISECO Teachers",
    body: "Arifa za simu zimeunganishwa kikamilifu kwenye kifaa hiki.",
    url: "/taarifa",
    tag: "mwiseco-push-test",
  }, profileId)
  if (!result.configured) return json({ error: "Mipangilio ya VAPID haijakamilika au si sahihi.", ...result }, 503)
  if (result.subscriptions === 0) return json({ error: "Kifaa hiki hakijasajiliwa kupokea arifa.", ...result }, 409)
  if (result.sent === 0) return json({ error: "Arifa ya majaribio haikutumwa. Hakiki VAPID key na subscription.", ...result }, 502)
  return json({ ok: true, ...result })
}

async function notifySecretary(title: string, message: string, eventType: string, payload: Record<string, unknown>) {
  await write("staff_notifications", "POST", {
    recipient_type: "secretary", recipient_email: SECRETARY_EMAIL,
    title, message, event_type: eventType, payload,
  })
  await sendPush("secretary", { title, body: message, url: "/dashboard/staff-communication", tag: eventType + "-" + crypto.randomUUID() })
}

async function handleStaffMessages(profileId: string): Promise<Response> {
  const messages = await rows(
    "staff_messages?select=id,conversation_id,sender_type,sender_profile_id,sender_email,recipient_type,recipient_profile_id,recipient_email,body,created_at,read_at&conversation_id=eq." +
    encodeURIComponent(profileId) + "&order=created_at.asc&limit=100",
  )
  return json({ messages })
}

async function handleSendStaffMessage(body: Record<string, unknown>, profileId: string): Promise<Response> {
  const message = String(body.message ?? "").trim()
  if (!message || message.length > 4000) return json({ error: "Ujumbe lazima uwe na herufi 1 hadi 4000." }, 400)
  const profile = (await rows("profiles?select=full_name&id=eq." + encodeURIComponent(profileId) + "&limit=1"))[0]
  if (!profile) return json({ error: "Akaunti ya mwalimu haipatikani." }, 404)
  const inserted = await write("staff_messages", "POST", {
    conversation_id: profileId,
    sender_type: "teacher", sender_profile_id: profileId,
    recipient_type: "secretary", recipient_email: SECRETARY_EMAIL,
    body: message,
  }, "return=representation")
  await notifySecretary(
    "Ujumbe mpya kutoka kwa mwalimu",
    String(profile.full_name || "Mwalimu") + ": " + message.slice(0, 180),
    "staff_message",
    { conversationId: profileId, teacherProfileId: profileId },
  )
  return json({ ok: true, message: Array.isArray(inserted) ? inserted[0] : inserted })
}

async function handleReadStaffMessage(body: Record<string, unknown>, profileId: string): Promise<Response> {
  const id = String(body.messageId ?? "")
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "Ujumbe haujatambuliwa." }, 400)
  await write(
    "staff_messages?id=eq." + encodeURIComponent(id) + "&recipient_type=eq.teacher&recipient_profile_id=eq." + encodeURIComponent(profileId),
    "PATCH",
    { read_at: new Date().toISOString() },
  )
  return json({ ok: true })
}

async function handleStaffNotificationRead(body: Record<string, unknown>, profileId: string): Promise<Response> {
  const id = String(body.notificationId ?? "")
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "Taarifa haijatambuliwa." }, 400)
  await write(
    "staff_notifications?id=eq." + encodeURIComponent(id) + "&recipient_type=eq.teacher&recipient_profile_id=eq." + encodeURIComponent(profileId),
    "PATCH",
    { read_at: new Date().toISOString() },
  )
  return json({ ok: true })
}

async function handleReadNotification(body: Record<string, unknown>, profileId: string): Promise<Response> {
  const id = String(body.notificationId ?? "")
  const source = String(body.source ?? "")
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "Taarifa haijatambuliwa." }, 400)
  if (source === "legacy") {
    await write("teacher_notifications?id=eq." + encodeURIComponent(id) + "&profile_id=eq." + encodeURIComponent(profileId), "PATCH", { read_at: new Date().toISOString() })
  } else if (source === "staff") {
    await write("staff_notifications?id=eq." + encodeURIComponent(id) + "&recipient_type=eq.teacher&recipient_profile_id=eq." + encodeURIComponent(profileId), "PATCH", { read_at: new Date().toISOString() })
  } else return json({ error: "Aina ya taarifa si sahihi." }, 400)
  return json({ ok: true })
}

async function handleDeleteReadNotification(body: Record<string, unknown>, profileId: string): Promise<Response> {
  const id = String(body.notificationId ?? "")
  const source = String(body.source ?? "")
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "Taarifa haijatambuliwa." }, 400)
  let path = ""
  if (source === "legacy") {
    path = "teacher_notifications?id=eq." + encodeURIComponent(id) +
      "&profile_id=eq." + encodeURIComponent(profileId) + "&read_at=not.is.null"
  } else if (source === "staff") {
    path = "staff_notifications?id=eq." + encodeURIComponent(id) +
      "&recipient_type=eq.teacher&recipient_profile_id=eq." + encodeURIComponent(profileId) +
      "&read_at=not.is.null"
  } else {
    return json({ error: "Aina ya taarifa si sahihi." }, 400)
  }
  await write(path, "DELETE")
  return json({ ok: true })
}

async function handleDeleteAllReadNotifications(profileId: string): Promise<Response> {
  const legacyPath = "teacher_notifications?profile_id=eq." + encodeURIComponent(profileId) + "&read_at=not.is.null"
  const staffPath = "staff_notifications?recipient_type=eq.teacher&recipient_profile_id=eq." +
    encodeURIComponent(profileId) + "&read_at=not.is.null"
  const legacy = await write(legacyPath, "DELETE", undefined, "return=representation")
  const staff = await write(staffPath, "DELETE", undefined, "return=representation")
  const deleted = (Array.isArray(legacy) ? legacy.length : 0) + (Array.isArray(staff) ? staff.length : 0)
  return json({ ok: true, deleted })
}

async function handlePushSubscription(body: Record<string, unknown>, profileId: string): Promise<Response> {
  const subscription = body.subscription && typeof body.subscription === "object"
    ? body.subscription as Record<string, any> : {}
  const endpoint = String(subscription.endpoint ?? "")
  const p256dh = String(subscription.keys?.p256dh ?? "")
  const auth = String(subscription.keys?.auth ?? "")
  if (!endpoint.startsWith("https://") || endpoint.length > 2048 || !p256dh || !auth) {
    return json({ error: "Push subscription si sahihi." }, 400)
  }
  await write("staff_push_subscriptions?on_conflict=endpoint", "POST", {
    owner_type: "teacher", owner_profile_id: profileId,
    endpoint, p256dh, auth,
    user_agent: String(body.userAgent ?? "").slice(0, 300),
    updated_at: new Date().toISOString(),
  }, "resolution=merge-duplicates,return=minimal")
  return json({ ok: true })
}

async function handlePushUnsubscribe(body: Record<string, unknown>, profileId: string): Promise<Response> {
  const endpoint = String(body.endpoint ?? "")
  if (!endpoint.startsWith("https://") || endpoint.length > 2048) return json({ error: "Endpoint si sahihi." }, 400)
  await db(
    "staff_push_subscriptions?owner_type=eq.teacher&owner_profile_id=eq." + encodeURIComponent(profileId) + "&endpoint=eq." + encodeURIComponent(endpoint),
    { method: "DELETE" },
  )
  return json({ ok: true })
}

async function requireChatMembership(conversationId: string, profileId: string): Promise<any | null> {
  if (!/^[0-9a-f-]{36}$/i.test(conversationId)) return null;
  const members = await rows(
    "chat_participants?select=conversation_id,profile_id,participant_role,last_read_at&conversation_id=eq." +
    encodeURIComponent(conversationId) + "&profile_id=eq." + encodeURIComponent(profileId) + "&limit=1",
  );
  return members[0] ?? null;
}

async function activeTeacherIds(profileIds: string[]): Promise<string[]> {
  const unique = [...new Set(profileIds.filter((id) => /^[0-9a-f-]{36}$/i.test(id)))];
  if (!unique.length) return [];
  const credentials = await rows(
    "teacher_credentials?select=profile_id&is_active=eq.true&profile_id=" + inFilter(unique),
  );
  return [...new Set(credentials.map((item) => String(item.profile_id)))];
}

async function handleChatPeople(profileId: string): Promise<Response> {
  const credentials = await rows("teacher_credentials?select=profile_id&is_active=eq.true&order=created_at.asc&limit=500");
  const ids = [...new Set(credentials.map((item) => String(item.profile_id)).filter((id) => id !== profileId))];
  if (!ids.length) return json({ people: [] });
  const people = await rows(
    "profiles?select=id,full_name,role,subject,image_url&id=in." + inFilter(ids).slice(3) + "&order=full_name.asc",
  );
  return json({ people });
}

async function handleChatList(profileId: string, includeHidden = false): Promise<Response> {
  const memberships = await rows(
    "chat_participants?select=conversation_id,participant_role,last_read_at,hidden_at&profile_id=eq." +
    encodeURIComponent(profileId) + (includeHidden ? "&hidden_at=not.is.null" : "&hidden_at=is.null") + "&limit=200",
  );
  const ids = [...new Set(memberships.map((item) => String(item.conversation_id)))];
  if (!ids.length) return json({ conversations: [] });
  const [conversations, participants, messages] = await Promise.all([
    rows("chat_conversations?select=id,conversation_type,title,description,created_by,created_at,last_message_at,group_scope,group_subject_id,is_active&id=" +
      inFilter(ids) + "&is_active=eq.true&order=last_message_at.desc&limit=200"),
    rows("chat_participants?select=conversation_id,profile_id,participant_role&conversation_id=" + inFilter(ids) + "&limit=2000"),
    rows("chat_messages?select=id,conversation_id,sender_profile_id,body,created_at,deleted_at&conversation_id=" +
      inFilter(ids) + "&order=created_at.desc&limit=1000"),
  ]);
  const profileIds = [...new Set(participants.map((item) => String(item.profile_id)).filter((id) => id !== profileId))];
  const profiles = profileIds.length
    ? await rows("profiles?select=id,full_name,role,subject,image_url&id=" + inFilter(profileIds))
    : [];
  const memberByConversation = new Map<string, any[]>();
  for (const participant of participants) {
    const key = String(participant.conversation_id);
    memberByConversation.set(key, [...(memberByConversation.get(key) ?? []), participant]);
  }
  const messageByConversation = new Map<string, any>();
  for (const message of messages) {
    const key = String(message.conversation_id);
    if (!messageByConversation.has(key)) messageByConversation.set(key, message);
  }
  const membershipById = new Map(memberships.map((item) => [String(item.conversation_id), item]));
  const conversationsResult = conversations.map((conversation) => {
    const members = memberByConversation.get(String(conversation.id)) ?? [];
    const others = members.filter((item) => String(item.profile_id) !== profileId);
    const lastMessage = messageByConversation.get(String(conversation.id)) ?? null;
    const lastReadAt = membershipById.get(String(conversation.id))?.last_read_at;
    const unreadCount = messages.filter((message) =>
      String(message.conversation_id) === String(conversation.id) &&
      String(message.sender_profile_id) !== profileId &&
      (!lastReadAt || Date.parse(message.created_at) > Date.parse(lastReadAt))
    ).length;
    const person = conversation.conversation_type === "direct"
      ? profiles.find((item) => String(item.id) === String(others[0]?.profile_id)) ?? null
      : null;
    return {
      ...conversation,
      display_title: conversation.conversation_type === "group"
        ? conversation.title
        : String(person?.full_name ?? "Mwalimu"),
      display_image: person?.image_url ?? null,
      other_person: person,
      participant_count: members.length,
      last_message: lastMessage ? { ...lastMessage, body: lastMessage.deleted_at ? "Ujumbe umefutwa" : lastMessage.body } : null,
      unread_count: unreadCount,
      hidden_at: membershipById.get(String(conversation.id))?.hidden_at ?? null,
      my_role: membershipById.get(String(conversation.id))?.participant_role ?? "member",
    };
  });
  return json({ conversations: conversationsResult });
}

async function handleHideChat(body: Record<string, unknown>, profileId: string, hidden: boolean): Promise<Response> {
  const conversationId = String(body.conversationId ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(conversationId)) return json({ error: "Mazungumzo hayajatambuliwa." }, 400);
  const membership = await requireChatMembership(conversationId, profileId);
  if (!membership) return json({ error: "Huna ruhusa ya kubadilisha mazungumzo haya." }, 403);
  await write(
    "chat_participants?conversation_id=eq." + encodeURIComponent(conversationId) +
      "&profile_id=eq." + encodeURIComponent(profileId),
    "PATCH",
    { hidden_at: hidden ? new Date().toISOString() : null },
  );
  return json({ ok: true, hidden });
}

async function handleCreateDirectChat(body: Record<string, unknown>, profileId: string): Promise<Response> {
  const targetId = String(body.profileId ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(targetId) || targetId === profileId) {
    return json({ error: "Chagua mwalimu mwingine sahihi." }, 400);
  }
  const validIds = await activeTeacherIds([profileId, targetId]);
  if (validIds.length !== 2) return json({ error: "Mwalimu huyo hana akaunti hai ya MWISECO." }, 404);
  const directKey = [profileId, targetId].sort().join(":");
  const inserted = await write(
    "chat_conversations?on_conflict=direct_key",
    "POST",
    { conversation_type: "direct", direct_key: directKey, created_by: profileId },
    "resolution=merge-duplicates,return=representation",
  );
  const conversation = Array.isArray(inserted) ? inserted[0] : inserted;
  if (!conversation?.id) throw new Error("Chat haikuweza kuanzishwa.");
  await write(
    "chat_participants?on_conflict=conversation_id,profile_id",
    "POST",
    [
      { conversation_id: conversation.id, profile_id: profileId, participant_role: "member", hidden_at: null },
      { conversation_id: conversation.id, profile_id: targetId, participant_role: "member" },
    ],
    "resolution=merge-duplicates,return=minimal",
  );
  // Reopening a direct chat from the teacher directory restores it to this teacher's main list.
  await write(
    "chat_participants?conversation_id=eq." + encodeURIComponent(String(conversation.id)) +
      "&profile_id=eq." + encodeURIComponent(profileId),
    "PATCH",
    { hidden_at: null },
  );
  return json({ conversationId: conversation.id });
}

async function handleCreateChatGroup(body: Record<string, unknown>, profileId: string): Promise<Response> {
  const title = String(body.title ?? "").trim();
  const description = String(body.description ?? "").trim().slice(0, 500);
  const requested = Array.isArray(body.memberIds) ? body.memberIds.map(String) : [];
  const memberIds = [...new Set([profileId, ...requested])];
  if (title.length < 2 || title.length > 80) return json({ error: "Jina la kundi liwe na herufi 2 hadi 80." }, 400);
  if (memberIds.length < 2 || memberIds.length > 100) return json({ error: "Kundi liwe na walimu 2 hadi 100." }, 400);
  const validIds = await activeTeacherIds(memberIds);
  if (validIds.length !== memberIds.length) return json({ error: "Baadhi ya wanachama hawana akaunti hai za walimu." }, 400);
  const inserted = await write(
    "chat_conversations",
    "POST",
    { conversation_type: "group", title, description: description || null, created_by: profileId },
    "return=representation",
  );
  const conversation = Array.isArray(inserted) ? inserted[0] : inserted;
  if (!conversation?.id) throw new Error("Kundi halikuweza kuundwa.");
  await write(
    "chat_participants",
    "POST",
    memberIds.map((id) => ({
      conversation_id: conversation.id,
      profile_id: id,
      participant_role: id === profileId ? "admin" : "member",
    })),
    "return=minimal",
  );
  return json({ conversationId: conversation.id });
}

async function handleChatMessages(body: Record<string, unknown>, profileId: string): Promise<Response> {
  const conversationId = String(body.conversationId ?? "");
  const membership = await requireChatMembership(conversationId, profileId);
  if (!membership) return json({ error: "Huna ruhusa ya kufungua mazungumzo haya." }, 403);
  const limit = Math.min(100, Math.max(1, Number(body.limit) || 50));
  const before = String(body.before ?? "");
  const beforeFilter = before && !Number.isNaN(Date.parse(before))
    ? "&created_at=lt." + encodeURIComponent(before)
    : "";
  const messages = await rows(
    "chat_messages?select=id,conversation_id,sender_profile_id,body,reply_to_id,created_at,edited_at,deleted_at,message_type,attachment_path,attachment_name,attachment_mime,attachment_size,forwarded_from_id&conversation_id=eq." +
    encodeURIComponent(conversationId) + beforeFilter + "&order=created_at.desc&limit=" + limit,
  );
  const messageIds = messages.map((message) => String(message.id));
  const senderIds = [...new Set(messages.map((message) => String(message.sender_profile_id)))];
  const [senders, reactions, pins] = await Promise.all([
    senderIds.length ? rows("profiles?select=id,full_name&id=" + inFilter(senderIds)) : Promise.resolve([]),
    messageIds.length ? rows("chat_message_reactions?select=message_id,profile_id,emoji&message_id=" + inFilter(messageIds)) : Promise.resolve([]),
    rows("chat_pinned_messages?select=message_id,created_at&conversation_id=eq." + encodeURIComponent(conversationId)),
  ]);
  const enriched = await Promise.all(messages.reverse().map(async (message) => {
    const messageReactions = reactions.filter((reaction) => String(reaction.message_id) === String(message.id));
    const reactionSummary = CHAT_REACTIONS.map((emoji) => {
      const matches = messageReactions.filter((reaction) => reaction.emoji === emoji);
      return { emoji, count: matches.length, reacted_by_me: matches.some((reaction) => String(reaction.profile_id) === profileId) };
    }).filter((reaction) => reaction.count > 0);
    const attachmentUrl = message.attachment_path ? await signedChatAttachment(String(message.attachment_path)) : null;
    return {
      ...message,
      sender_name: senders.find((sender) => String(sender.id) === String(message.sender_profile_id))?.full_name ?? "Mwalimu",
      body: message.deleted_at ? "Ujumbe umefutwa" : message.body,
      attachment_url: attachmentUrl,
      reactions: reactionSummary,
      is_pinned: pins.some((pin) => String(pin.message_id) === String(message.id)),
    };
  }));
  return json({ messages: enriched, pinned: pins });
}

async function handleSendChatMessage(body: Record<string, unknown>, profileId: string): Promise<Response> {
  const conversationId = String(body.conversationId ?? "");
  const message = String(body.message ?? "").trim();
  if (!message || message.length > 4000) return json({ error: "Ujumbe lazima uwe na herufi 1 hadi 4000." }, 400);
  const membership = await requireChatMembership(conversationId, profileId);
  if (!membership) return json({ error: "Huna ruhusa ya kutuma ujumbe kwenye mazungumzo haya." }, 403);
  const replyToId = body.replyToId ? String(body.replyToId) : null;
  if (replyToId) {
    const parent = await rows("chat_messages?select=id&id=eq." + encodeURIComponent(replyToId) +
      "&conversation_id=eq." + encodeURIComponent(conversationId) + "&limit=1");
    if (!parent.length) return json({ error: "Ujumbe unaojibiwa haupatikani kwenye mazungumzo haya." }, 400);
  }
  const inserted = await write(
    "chat_messages",
    "POST",
    { conversation_id: conversationId, sender_profile_id: profileId, body: message, reply_to_id: replyToId },
    "return=representation",
  );
  const saved = Array.isArray(inserted) ? inserted[0] : inserted;
  const recipients = await rows(
    "chat_participants?select=profile_id&conversation_id=eq." + encodeURIComponent(conversationId) +
    "&profile_id=neq." + encodeURIComponent(profileId),
  );
  const sender = (await rows("profiles?select=full_name,image_url&id=eq." + encodeURIComponent(profileId) + "&limit=1"))[0];
  const notificationResults = await Promise.allSettled(recipients.map((recipient) => {
    const recipientId = String(recipient.profile_id)
    return write("staff_notifications", "POST", {
      recipient_type: "teacher",
      recipient_profile_id: recipientId,
      title: "Ujumbe mpya wa chat",
      message: String(sender?.full_name ?? "Mwalimu") + ": " + message.slice(0, 160),
      event_type: "chat_message",
      payload: { conversationId, messageId: saved?.id },
    })
  }))
  notificationResults.forEach((result, index) => {
    if (result.status === "rejected") {
      console.error("Chat in-app notification insert failed", String(recipients[index]?.profile_id ?? ""), result.reason)
    }
  })

  // Deliver the websocket event before slower push requests so open chats update immediately.
  await broadcastChatUpdate(conversationId, String(saved?.id ?? ""), recipients.map((item) => String(item.profile_id)))

  await Promise.allSettled(recipients.map(async (recipient) => {
    const recipientId = String(recipient.profile_id)
    try {
      const delivery = await sendPush("teacher", {
        title: String(sender?.full_name ?? "Mwalimu"),
        body: message.slice(0, 160),
        // Android may show this as the expanded notification image.
        // Keep the small icon branded with the school app.
        image: typeof sender?.image_url === "string" && sender.image_url.startsWith("https://")
          ? sender.image_url.slice(0, 2048)
          : "",
        // Deep-link to the exact conversation when the teacher taps the system notification.
        url: "/chat?conversationId=" + encodeURIComponent(conversationId) +
          "&messageId=" + encodeURIComponent(String(saved?.id ?? "")),
        // Each message gets its own notification so later messages do not replace earlier alerts.
        tag: "chat-" + String(saved?.id ?? crypto.randomUUID()),
        recipientProfileId: recipientId,
      }, recipientId)
      if (!delivery.sent) {
        console.warn("Chat push was not delivered", {
          recipientProfileId: recipientId,
          subscriptions: delivery.subscriptions,
          sent: delivery.sent,
          failed: delivery.failed,
          expired: delivery.expired,
          configured: delivery.configured,
        })
      }
    } catch (error) {
      console.error("Chat push request failed", recipientId, error)
    }
  }))
  return json({ message: saved })
}


const CHAT_REACTIONS = ["👍", "❤️", "😂", "😮", "🙏", "🎉"];
const CHAT_ALLOWED_MIME = new Set([
  "image/jpeg", "image/png", "image/webp", "application/pdf", "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/plain", "audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/wav",
]);

function safeChatFilename(value: string): string {
  const cleaned = value.normalize("NFKC").replace(/[^a-zA-Z0-9._-]/g, "_").replace(/^\.+/, "").slice(0, 100);
  return cleaned || "attachment";
}

async function signedChatAttachment(path: string): Promise<string | null> {
  const response = await fetch(SUPABASE_URL.replace(/\/$/, "") +
    "/storage/v1/object/sign/teacher-chat-private/" +
    path.split("/").map(encodeURIComponent).join("/"), {
      method: "POST",
      headers: serviceHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ expiresIn: 3600 }),
    });
  if (!response.ok) {
    console.error("Chat signed URL failed", response.status, (await response.text()).slice(0, 200));
    return null;
  }
  const result = await response.json();
  const signed = String(result.signedURL ?? result.signedUrl ?? "");
  return signed.startsWith("http") ? signed : SUPABASE_URL.replace(/\/$/, "") + "/storage/v1" + signed;
}

async function handleEditChatMessage(body: Record<string, unknown>, profileId: string): Promise<Response> {
  const messageId = String(body.messageId ?? "");
  const text = String(body.message ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(messageId) || !text || text.length > 4000) {
    return json({ error: "Ujumbe au kitambulisho si sahihi." }, 400);
  }
  const found = await rows("chat_messages?select=id,conversation_id,sender_profile_id,created_at,deleted_at,message_type&id=eq." +
    encodeURIComponent(messageId) + "&limit=1");
  const message = found[0];
  if (!message || String(message.sender_profile_id) !== profileId || message.deleted_at) {
    return json({ error: "Unaweza kuhariri ujumbe wako pekee." }, 403);
  }
  if (message.message_type !== "text" || Date.now() - Date.parse(message.created_at) > 15 * 60 * 1000) {
    return json({ error: "Ujumbe wa maandishi unaweza kuhaririwa ndani ya dakika 15." }, 400);
  }
  if (!await requireChatMembership(String(message.conversation_id), profileId)) return json({ error: "Huna ruhusa." }, 403);
  const updated = await write("chat_messages?id=eq." + encodeURIComponent(messageId) + "&select=id,body,edited_at",
    "PATCH", { body: text, edited_at: new Date().toISOString() }, "return=representation");
  return json({ message: Array.isArray(updated) ? updated[0] : updated });
}

async function handleDeleteChatMessage(body: Record<string, unknown>, profileId: string): Promise<Response> {
  const messageId = String(body.messageId ?? "");
  const found = await rows("chat_messages?select=id,conversation_id,sender_profile_id,deleted_at&id=eq." +
    encodeURIComponent(messageId) + "&limit=1");
  const message = found[0];
  if (!message || String(message.sender_profile_id) !== profileId || message.deleted_at) {
    return json({ error: "Unaweza kufuta ujumbe wako pekee." }, 403);
  }
  if (!await requireChatMembership(String(message.conversation_id), profileId)) return json({ error: "Huna ruhusa." }, 403);
  await write("chat_messages?id=eq." + encodeURIComponent(messageId), "PATCH", {
    body: "Ujumbe umefutwa",
    deleted_at: new Date().toISOString(),
    attachment_path: null,
    attachment_name: null,
    attachment_mime: null,
    attachment_size: null,
  });
  return json({ ok: true });
}

async function handleChatReaction(body: Record<string, unknown>, profileId: string): Promise<Response> {
  const messageId = String(body.messageId ?? "");
  const emoji = String(body.emoji ?? "");
  if (!CHAT_REACTIONS.includes(emoji)) return json({ error: "Reaction hairuhusiwi." }, 400);
  const found = await rows("chat_messages?select=id,conversation_id&id=eq." + encodeURIComponent(messageId) + "&limit=1");
  const message = found[0];
  if (!message || !await requireChatMembership(String(message.conversation_id), profileId)) return json({ error: "Huna ruhusa." }, 403);
  const existing = await rows("chat_message_reactions?select=id&message_id=eq." + encodeURIComponent(messageId) +
    "&profile_id=eq." + encodeURIComponent(profileId) + "&emoji=eq." + encodeURIComponent(emoji) + "&limit=1");
  if (existing.length) {
    await db("chat_message_reactions?id=eq." + encodeURIComponent(existing[0].id), { method: "DELETE" });
    return json({ ok: true, active: false });
  }
  await write("chat_message_reactions", "POST", { message_id: messageId, profile_id: profileId, emoji });
  return json({ ok: true, active: true });
}

async function handlePinChatMessage(body: Record<string, unknown>, profileId: string): Promise<Response> {
  const messageId = String(body.messageId ?? "");
  const pin = body.pin !== false;
  const found = await rows("chat_messages?select=id,conversation_id&id=eq." + encodeURIComponent(messageId) + "&limit=1");
  const message = found[0];
  if (!message || !await requireChatMembership(String(message.conversation_id), profileId)) return json({ error: "Huna ruhusa." }, 403);
  const membership = await requireChatMembership(String(message.conversation_id), profileId);
  if (pin) {
    await write("chat_pinned_messages?on_conflict=conversation_id,message_id", "POST", {
      conversation_id: message.conversation_id, message_id: messageId, pinned_by: profileId,
    }, "resolution=merge-duplicates,return=minimal");
  } else {
    await db("chat_pinned_messages?conversation_id=eq." + encodeURIComponent(String(message.conversation_id)) +
      "&message_id=eq." + encodeURIComponent(messageId), { method: "DELETE" });
  }
  return json({ ok: true, role: membership?.participant_role });
}

async function handleSearchChat(body: Record<string, unknown>, profileId: string): Promise<Response> {
  const conversationId = String(body.conversationId ?? "");
  const term = String(body.query ?? "").trim().slice(0, 80);
  if (term.length < 2) return json({ messages: [] });
  if (!await requireChatMembership(conversationId, profileId)) return json({ error: "Huna ruhusa." }, 403);
  const matches = await rows("chat_messages?select=id,conversation_id,sender_profile_id,body,created_at,deleted_at&conversation_id=eq." +
    encodeURIComponent(conversationId) + "&body=ilike." + encodeURIComponent("*" + term.replace(/[,*()]/g, "") + "*") +
    "&deleted_at=is.null&order=created_at.desc&limit=40");
  return json({ messages: matches.reverse() });
}

async function handleForwardChatMessage(body: Record<string, unknown>, profileId: string): Promise<Response> {
  const messageId = String(body.messageId ?? "");
  const targetConversationId = String(body.targetConversationId ?? "");
  const originalRows = await rows("chat_messages?select=id,conversation_id,body,message_type,attachment_path,attachment_name,attachment_mime,attachment_size,deleted_at&id=eq." +
    encodeURIComponent(messageId) + "&limit=1");
  const original = originalRows[0];
  if (!original || original.deleted_at || !await requireChatMembership(String(original.conversation_id), profileId)) {
    return json({ error: "Ujumbe wa ku-forward haupatikani." }, 404);
  }
  if (!await requireChatMembership(targetConversationId, profileId)) return json({ error: "Huna ruhusa kwenye chat lengwa." }, 403);
  const inserted = await write("chat_messages", "POST", {
    conversation_id: targetConversationId,
    sender_profile_id: profileId,
    body: original.body,
    message_type: original.message_type,
    attachment_path: original.attachment_path,
    attachment_name: original.attachment_name,
    attachment_mime: original.attachment_mime,
    attachment_size: original.attachment_size,
    forwarded_from_id: original.id,
  }, "return=representation");
  const saved = Array.isArray(inserted) ? inserted[0] : inserted
  await broadcastChatUpdate(targetConversationId, String(saved?.id ?? ""))
  return json({ message: saved });
}

async function handleUploadChatAttachment(body: Record<string, unknown>, profileId: string): Promise<Response> {
  const conversationId = String(body.conversationId ?? "");
  if (!await requireChatMembership(conversationId, profileId)) return json({ error: "Huna ruhusa kwenye chat hii." }, 403);
  const mime = String(body.mimeType ?? "").toLowerCase().split(";")[0].trim();
  const filename = safeChatFilename(String(body.filename ?? "attachment"));
  const encoded = String(body.base64 ?? "");
  if (!CHAT_ALLOWED_MIME.has(mime)) return json({ error: "Aina hii ya faili hairuhusiwi." }, 400);
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(encoded) || encoded.length > 5_600_000) return json({ error: "Faili si sahihi au ni kubwa mno." }, 400);
  const raw = atob(encoded);
  if (!raw.length || raw.length > 4 * 1024 * 1024) return json({ error: "Faili lisizidi MB 10." }, 400);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  const extension = filename.includes(".") ? filename.split(".").pop()!.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8) : "bin";
  const objectPath = conversationId + "/" + profileId + "/" + crypto.randomUUID() + "." + extension;
  const upload = await fetch(SUPABASE_URL.replace(/\/$/, "") + "/storage/v1/object/teacher-chat-private/" +
    objectPath.split("/").map(encodeURIComponent).join("/"), {
      method: "POST",
      headers: serviceHeaders({ "Content-Type": mime, "x-upsert": "false" }),
      body: bytes,
    });
  if (!upload.ok) {
    console.error("Chat attachment upload failed", upload.status, (await upload.text()).slice(0, 250));
    return json({ error: "Faili halikuweza kuhifadhiwa. Jaribu tena." }, 500);
  }
  const messageType = mime.startsWith("image/") ? "image" : mime.startsWith("audio/") ? "audio" : "file";
  const caption = String(body.caption ?? "").trim().slice(0, 500);
  const inserted = await write("chat_messages", "POST", {
    conversation_id: conversationId,
    sender_profile_id: profileId,
    body: caption || filename,
    message_type: messageType,
    attachment_path: objectPath,
    attachment_name: filename,
    attachment_mime: mime,
    attachment_size: raw.length,
  }, "return=representation");
  const saved = Array.isArray(inserted) ? inserted[0] : inserted;
  await broadcastChatUpdate(conversationId, String(saved?.id ?? ""))
  const url = await signedChatAttachment(objectPath);
  return json({ message: { ...saved, attachment_url: url } });
}

async function handleMarkChatRead(body: Record<string, unknown>, profileId: string): Promise<Response> {
  const conversationId = String(body.conversationId ?? "");
  const membership = await requireChatMembership(conversationId, profileId);
  if (!membership) return json({ error: "Huna ruhusa ya kusasisha mazungumzo haya." }, 403);
  await write(
    "chat_participants?conversation_id=eq." + encodeURIComponent(conversationId) +
    "&profile_id=eq." + encodeURIComponent(profileId),
    "PATCH",
    { last_read_at: new Date().toISOString() },
  );
  return json({ ok: true });
}

async function handleDashboard(profileId: string): Promise<Response> {
  const profileQuery = new URLSearchParams({
    select: "id,full_name,role,subject,bio,image_url",
    id: "eq." + profileId,
    limit: "1",
  })
  const profile = (await rows("profiles?" + profileQuery.toString()))[0]
  if (!profile) return json({ error: "Akaunti ya mwalimu haipatikani." }, 404)

  const assigned = await rows(
    "result_request_subjects?select=id,request_id,subject_id,subject_name,assigned_profile_id,created_at&assigned_profile_id=eq." +
      profileId + "&order=created_at.desc",
  )
  const requestIds = [...new Set(assigned.map((item) => String(item.request_id)).filter(Boolean))]
  const subjectIds = assigned.map((item) => String(item.id))
  const requestRows = requestIds.length
    ? await rows("result_requests?select=id,title,exam_type,form,year,instructions,due_at,status,workflow_status,exam_date,max_marks,grading_scale,created_at&id=" + inFilter(requestIds))
    : []
  const progressRows = subjectIds.length
    ? await rows("teacher_result_progress?select=id,request_subject_id,students_total,students_entered,status,completed_at,updated_at&profile_id=eq." +
      profileId + "&request_subject_id=" + inFilter(subjectIds))
    : []
  const rosterRows = subjectIds.length
    ? await rows("result_request_students?select=id,request_subject_id,student_id,student_number,student_name&request_subject_id=" + inFilter(subjectIds) + "&order=student_number.asc")
    : []
  const markRows = subjectIds.length
    ? await rows("teacher_result_entries?select=id,request_subject_id,student_id,student_number,student_name,marks,is_abs&profile_id=eq." + profileId + "&request_subject_id=" + inFilter(subjectIds))
    : []
  const [legacyNotifications, staffNotifications] = await Promise.all([
    rows("teacher_notifications?select=id,title,message,read_at,created_at&profile_id=eq." + profileId + "&order=created_at.desc&limit=30"),
    rows("staff_notifications?select=id,title,message,read_at,created_at,event_type,payload&recipient_type=eq.teacher&recipient_profile_id=eq." + profileId + "&order=created_at.desc&limit=30"),
  ])
  const notifications = [...legacyNotifications, ...staffNotifications]
    .map((item) => ({ ...item, source: legacyNotifications.some((x) => x.id === item.id) ? "legacy" : "staff" }))
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .slice(0, 50)
  const requests = assigned
    .map((item) => ({
      ...item,
      request: requestRows.find((request) => request.id === item.request_id) ?? null,
      progress: progressRows.find((progress) => progress.request_subject_id === item.id) ?? null,
      students: rosterRows.filter((student) => student.request_subject_id === item.id).map((student) => ({
        ...student,
        mark: markRows.find((mark) => mark.student_id === student.student_id || mark.student_number === student.student_number)?.marks ?? null,
        is_abs: markRows.find((mark) => mark.student_id === student.student_id || mark.student_number === student.student_number)?.is_abs ?? false,
      })),
    }))
    .filter((item) => item.request?.status !== "closed")
  return json({ teacher: profile, requests, notifications, progress: progressRows })
}




function normalizeTeacherSubject(value: unknown): string {
  return String(value ?? "").trim().toLocaleLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ");
}

const REQUIRED_SUBJECT_KEYS = new Set([
  "mathematics", "kiswahili", "english", "business study", "geography",
  "historia ya tanzania na maadili",
]);

async function teacherSubjectContext(profileId: string): Promise<any> {
  const profile = (await rows("profiles?select=id,full_name,subject,forms&id=eq." + encodeURIComponent(profileId) + "&limit=1"))[0];
  if (!profile) throw new Error("Akaunti ya mwalimu haipatikani.");
  const assignedNames = String(profile.subject ?? "").split(/[,;|]/).map(normalizeTeacherSubject).filter(Boolean);
  const formNames = Array.isArray(profile.forms) ? profile.forms.map(normalizeTeacherSubject).filter(Boolean) : [];
  if (!assignedNames.length || !formNames.length) throw new Error("Masomo au vidato vya mwalimu havijapangwa kwenye akaunti yake.");
  const [subjects, forms] = await Promise.all([
    rows("subjects?select=id,name,name_en&order=name.asc&limit=500"),
    rows("forms?select=id,name&limit=100"),
  ]);
  const aliases: Record<string, string> = { "english language": "english" };
  const normalizedNames = assignedNames.map((name: string) => aliases[name] ?? name);
  const teacherSubjects = subjects.filter((subject: any) => {
    const name = normalizeTeacherSubject(subject.name);
    const nameEn = normalizeTeacherSubject(subject.name_en);
    return normalizedNames.includes(name) || normalizedNames.includes(nameEn);
  });
  if (!teacherSubjects.length) throw new Error("Masomo ya mwalimu hayajalingana na masomo yaliyopo kwenye kanzidata.");
  const teacherForms = forms.filter((form: any) => formNames.includes(normalizeTeacherSubject(form.name)));
  if (!teacherForms.length) throw new Error("Vidato vya mwalimu havijalingana na vidato vya shule.");
  return { profile, subjects: teacherSubjects, forms: teacherForms };
}

async function handleSubjectRoster(profileId: string): Promise<Response> {
  const context = await teacherSubjectContext(profileId);
  const subjectIds = context.subjects.map((s: any) => String(s.id));
  const formIds = context.forms.map((f: any) => String(f.id));
  const [students, enrollments] = await Promise.all([
    rows("students?select=id,student_number,full_name,form_id,academic_year,sex,is_active&is_active=eq.true&form_id=" + inFilter(formIds) + "&order=student_number.asc&limit=10000"),
    rows("student_subjects?select=id,student_id,subject_id,academic_year,approval_status,created_at&subject_id=" + inFilter(subjectIds) + "&order=created_at.desc&limit=20000"),
  ]);
  const formsById = new Map(context.forms.map((f: any) => [String(f.id), String(f.name)]));
  const allowedStudents = students.filter((student: any) => student.is_active && formsById.has(String(student.form_id)));
  const subjectData = context.subjects.map((subject: any) => {
    const required = REQUIRED_SUBJECT_KEYS.has(normalizeTeacherSubject(subject.name));
    const enrolled = enrollments
      .filter((item: any) => item.subject_id === subject.id && item.approval_status !== "rejected")
      .map((item: any) => {
        const student = allowedStudents.find((s: any) => s.id === item.student_id && String(s.academic_year) === String(item.academic_year));
        return student ? {
          id: student.id, student_number: student.student_number, full_name: student.full_name,
          form: formsById.get(String(student.form_id)) ?? "", academic_year: student.academic_year,
          sex: student.sex, approval_status: item.approval_status,
        } : null;
      }).filter(Boolean)
      .sort((a: any, b: any) => String(a.student_number).localeCompare(String(b.student_number), undefined, { numeric: true }));
    return { id: subject.id, name: subject.name, required, can_add_students: !required, students: enrolled };
  });
  return json({
    subjects: subjectData,
    available_students: allowedStudents.map((student: any) => ({
      id: student.id, student_number: student.student_number, full_name: student.full_name,
      form: formsById.get(String(student.form_id)) ?? "", academic_year: student.academic_year,
      sex: student.sex,
    })),
    forms: context.forms.map((f: any) => f.name),
  });
}

async function handleAddSubjectStudent(body: Record<string, unknown>, profileId: string): Promise<Response> {
  const subjectId = String(body.subjectId ?? "");
  const studentId = String(body.studentId ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(subjectId) || !/^[0-9a-f-]{36}$/i.test(studentId)) {
    return json({ error: "Chagua somo na mwanafunzi sahihi." }, 400);
  }
  const context = await teacherSubjectContext(profileId);
  const subject = context.subjects.find((s: any) => String(s.id) === subjectId);
  if (!subject) return json({ error: "Huna ruhusa ya kusimamia somo hili." }, 403);
  if (REQUIRED_SUBJECT_KEYS.has(normalizeTeacherSubject(subject.name))) {
    return json({ error: "Somo hili ni la lazima na wanafunzi huunganishwa kiotomatiki." }, 409);
  }
  const formIds = context.forms.map((f: any) => String(f.id));
  const student = (await rows("students?select=id,student_number,full_name,form_id,academic_year,is_active&id=eq." + encodeURIComponent(studentId) + "&limit=1"))[0];
  if (!student || student.is_active !== true || !formIds.includes(String(student.form_id))) {
    return json({ error: "Mwanafunzi hayupo kwenye vidato ulivyopangiwa au si hai." }, 403);
  }
  const existing = (await rows("student_subjects?select=id,approval_status&student_id=eq." + encodeURIComponent(studentId) +
    "&subject_id=eq." + encodeURIComponent(subjectId) + "&academic_year=eq." + encodeURIComponent(String(student.academic_year)) + "&limit=1"))[0];
  if (existing?.approval_status === "approved") return json({ ok: true, alreadyAdded: true });
  const now = new Date().toISOString();
  await write("student_subjects?on_conflict=student_id,subject_id,academic_year", "POST", {
    student_id: studentId, subject_id: subjectId, academic_year: String(student.academic_year),
    approval_status: "approved", approved_at: now,
    approved_by: String(context.profile.full_name ?? "Mwalimu").slice(0, 180),
    approval_note: "Ameongezwa kwenye somo na mwalimu anayehusika.",
  }, "resolution=merge-duplicates,return=minimal");
  return json({ ok: true, alreadyAdded: false });
}


async function handleRemoveSubjectStudent(body: Record<string, unknown>, profileId: string): Promise<Response> {
  const subjectId = String(body.subjectId ?? "");
  const studentId = String(body.studentId ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(subjectId) || !/^[0-9a-f-]{36}$/i.test(studentId)) {
    return json({ error: "Chagua somo na mwanafunzi sahihi." }, 400);
  }
  const context = await teacherSubjectContext(profileId);
  const subject = context.subjects.find((s: any) => String(s.id) === subjectId);
  if (!subject) return json({ error: "Huna ruhusa ya kusimamia somo hili." }, 403);
  if (REQUIRED_SUBJECT_KEYS.has(normalizeTeacherSubject(subject.name))) {
    return json({ error: "Huwezi kuondoa mwanafunzi kwenye somo la lazima." }, 409);
  }
  const formIds = context.forms.map((f: any) => String(f.id));
  const student = (await rows("students?select=id,form_id,academic_year,is_active&id=eq." + encodeURIComponent(studentId) + "&limit=1"))[0];
  if (!student || student.is_active !== true || !formIds.includes(String(student.form_id))) {
    return json({ error: "Mwanafunzi hayupo kwenye vidato ulivyopangiwa au si hai." }, 403);
  }
  const enrollment = (await rows("student_subjects?select=id,approval_status&student_id=eq." + encodeURIComponent(studentId) +
    "&subject_id=eq." + encodeURIComponent(subjectId) + "&academic_year=eq." + encodeURIComponent(String(student.academic_year)) + "&limit=1"))[0];
  if (!enrollment || enrollment.approval_status === "rejected") {
    return json({ error: "Mwanafunzi huyu hayupo tena kwenye orodha ya somo hili." }, 404);
  }
  // Preserve the enrollment record for audit/re-addition; rejected rows are excluded from the active roster.
  const updated = await write(
    "student_subjects?id=eq." + encodeURIComponent(enrollment.id) + "&approval_status=in.(approved,pending)",
    "PATCH",
    { approval_status: "rejected", approval_note: "Usajili wa somo umeondolewa na mwalimu anayehusika." },
    "return=representation",
  );
  if (!Array.isArray(updated) || updated.length === 0) return json({ error: "Orodha imebadilika. Sasisha ukurasa ujaribu tena." }, 409);
  return json({ ok: true });
}

function normalizeApprovalValue(value: unknown): string {
  return String(value ?? "").trim().toLocaleLowerCase().normalize("NFD").replace(/[\\u0300-\\u036f]/g, "").replace(/\\s+/g, " ")
}

const NEW_CURRICULUM_CORE = new Set([
  "mathematics", "basic mathematics", "kiswahili", "english", "english language",
  "business study", "business studies", "business education", "geography",
  "historia ya tanzania na maadili",
])
const OLD_CURRICULUM_CORE = new Set([
  "civics", "kiswahili", "english", "english language", "mathematics",
  "basic mathematics", "history", "biology", "geography",
])

function isElectiveSubjectForForm(subjectName: string, formName: string, cohortStartYear?: number | null): boolean {
  const formNumber = Number(normalizeApprovalValue(formName).match(/form\\s*(\\d+)/)?.[1] ?? 0)
  if (!formNumber) return false
  const oldCurriculum = cohortStartYear != null
    ? Number(cohortStartYear) <= 2024
    : formNumber === 4
  const coreSubjects = oldCurriculum ? OLD_CURRICULUM_CORE : NEW_CURRICULUM_CORE
  return !coreSubjects.has(normalizeApprovalValue(subjectName))
}

async function approvalReviewer(profileId: string): Promise<any | null> {
  const profile = (await rows("profiles?select=id,full_name,role,subject,forms&id=eq." + encodeURIComponent(profileId) + "&limit=1"))[0]
  if (!profile) return null
  const credential = (await rows("teacher_credentials?select=profile_id&profile_id=eq." + encodeURIComponent(profileId) + "&is_active=eq.true&limit=1"))[0]
  if (!credential) return null
  const subjects = String(profile.subject ?? "").split(/[,;|]/).map(normalizeApprovalValue).filter(Boolean)
  const forms = Array.isArray(profile.forms) ? profile.forms.map(normalizeApprovalValue) : []
  if (!subjects.length || !forms.length) return null
  const hasElective = subjects.some(subject => forms.some((form: string) => isElectiveSubjectForForm(subject, form)))
  if (!hasElective) return null
  return { ...profile, _subjectKeys: subjects, _formKeys: forms }
}

function reviewerCanReview(reviewer: any, subjectName: string, formName: string, cohortStartYear?: number | null): boolean {
  return reviewer._subjectKeys.includes(normalizeApprovalValue(subjectName))
    && reviewer._formKeys.includes(normalizeApprovalValue(formName))
    && isElectiveSubjectForForm(subjectName, formName, cohortStartYear)
}

async function handleListSubjectApprovals(profileId: string): Promise<Response> {
  const reviewer = await approvalReviewer(profileId)
  if (!reviewer) return json({ error: "Sehemu hii inapatikana kwa mwalimu mwenye akaunti halali tu." }, 403)
  const assignedSubjects = String(reviewer.subject ?? "").split(/[,;|]/).map(normalizeApprovalValue).filter(Boolean)
  const allSubjects = await rows("subjects?select=id,name")
  const subjectRows = allSubjects.filter(x => assignedSubjects.includes(normalizeApprovalValue(x.name)))
  const subjectIds = subjectRows.map(x => String(x.id))
  if (!subjectIds.length) return json({ pending: [], history: [], counts: { pending: 0, approved: 0, rejected: 0 } })

  // Load pending enrollments in small pages. Large IN filters containing hundreds
  // of UUIDs can exceed URL/proxy limits and make the whole endpoint unavailable.
  const pending: any[] = []
  const pendingPath = "student_subjects?select=id,student_id,subject_id,academic_year,approval_status,created_at,approval_note&approval_status=eq.pending&subject_id=" + inFilter(subjectIds) + "&order=created_at.asc"
  const pageSize = 100
  for (let offset = 0; ; offset += pageSize) {
    const page = await rows(pendingPath + "&limit=" + pageSize + "&offset=" + offset)
    pending.push(...page)
    if (page.length < pageSize) break
  }
  const history = await rows("student_subject_approval_history?select=id,student_subject_id,student_id,subject_id,academic_year,previous_status,new_status,reviewed_by_profile_id,reviewer_name,note,reviewed_at&subject_id=" + inFilter(subjectIds) + "&order=reviewed_at.desc&limit=100")
  const studentIds = [...new Set([...pending.map(x => String(x.student_id)), ...history.map(x => String(x.student_id))])]
  const students: any[] = []
  const idChunkSize = 80
  for (let i = 0; i < studentIds.length; i += idChunkSize) {
    const chunk = studentIds.slice(i, i + idChunkSize)
    students.push(...await rows("students?select=id,student_number,full_name,sex,form_id,academic_year,cohort_start_year&id=" + inFilter(chunk)))
  }
  const formIds = [...new Set(students.map(x => String(x.form_id)))]
  const formRows: any[] = []
  for (let i = 0; i < formIds.length; i += idChunkSize) {
    const chunk = formIds.slice(i, i + idChunkSize)
    formRows.push(...await rows("forms?select=id,name&id=" + inFilter(chunk)))
  }
  const enrich = (item: any) => {
    const student = students.find(x => x.id === item.student_id)
    const subject = subjectRows.find(x => x.id === item.subject_id)
    const form = formRows.find(x => x.id === student?.form_id)
    return { ...item, student: student ?? null, subject: subject ?? null, form: form?.name ?? null }
  }
  const eligiblePending = pending.map(enrich).filter(x => x.student && x.subject && x.form && reviewerCanReview(reviewer, x.subject.name, x.form, x.student.cohort_start_year))
  const eligibleHistory = history.map(enrich).filter(x => x.student && x.subject && x.form && reviewerCanReview(reviewer, x.subject.name, x.form, x.student.cohort_start_year))
  return json({
    pending: eligiblePending,
    history: eligibleHistory,
    counts: {
      pending: eligiblePending.length,
      approved: eligibleHistory.filter(x => x.new_status === "approved").length,
      rejected: eligibleHistory.filter(x => x.new_status === "rejected").length,
    },
  })
}

async function handleReviewStudentSubject(body: Record<string, unknown>, profileId: string): Promise<Response> {
  const reviewer = await approvalReviewer(profileId)
  if (!reviewer) return json({ error: "Huna ruhusa ya kufanya uhakiki huu." }, 403)
  const enrollmentId = String(body.enrollmentId ?? "")
  const status = String(body.status ?? "")
  const note = String(body.note ?? "").trim().slice(0, 1000)
  if (!/^[0-9a-f-]{36}$/i.test(enrollmentId)) return json({ error: "Uchaguzi wa mwanafunzi haujatambuliwa." }, 400)
  if (!["approved", "rejected"].includes(status)) return json({ error: "Chagua kuidhinisha au kukataa." }, 400)

  const enrollment = (await rows("student_subjects?select=id,student_id,subject_id,academic_year,approval_status&id=eq." + encodeURIComponent(enrollmentId) + "&limit=1"))[0]
  if (!enrollment || enrollment.approval_status !== "pending") return json({ error: "Ombi hili halipo kwenye orodha ya yanayosubiri au tayari limehakikiwa." }, 409)
  const [studentRows, subjectRows] = await Promise.all([
    rows("students?select=id,form_id,cohort_start_year&id=eq." + encodeURIComponent(enrollment.student_id) + "&limit=1"),
    rows("subjects?select=id,name&id=eq." + encodeURIComponent(enrollment.subject_id) + "&limit=1"),
  ])
  const student = studentRows[0], subject = subjectRows[0]
  if (!student || !subject) return json({ error: "Taarifa za mwanafunzi au somo hazijapatikana." }, 404)
  const form = (await rows("forms?select=id,name&id=eq." + encodeURIComponent(student.form_id) + "&limit=1"))[0]
  if (!form || !reviewerCanReview(reviewer, subject.name, form.name, student.cohort_start_year)) return json({ error: "Unaweza kuhakiki masomo na vidato ulivyopangiwa pekee." }, 403)

  const rpcResponse = await db("rpc/review_student_subject_enrollment", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      p_enrollment_id: enrollmentId,
      p_reviewer_profile_id: profileId,
      p_reviewer_name: String(reviewer.full_name ?? "Mwalimu").slice(0, 180),
      p_new_status: status,
      p_note: note || null,
    }),
  })
  if (!rpcResponse.ok) {
    const detail = (await rpcResponse.text()).slice(0, 300)
    console.error("Subject approval RPC failed", rpcResponse.status, detail)
    return json({ error: "Imeshindikana kuhifadhi uamuzi. Huenda rekodi tayari imehakikiwa; onyesha upya orodha." }, 409)
  }
  return json({ ok: true, status, enrollmentId })
}

async function assignedSubject(requestSubjectId: string, profileId: string): Promise<any | null> {
  if (!/^[0-9a-f-]{36}$/i.test(requestSubjectId)) return null
  const query = new URLSearchParams({
    select: "id,request_id,subject_name,assigned_profile_id",
    id: "eq." + requestSubjectId,
    assigned_profile_id: "eq." + profileId,
    limit: "1",
  })
  return (await rows("result_request_subjects?" + query.toString()))[0] ?? null
}

async function subjectAlreadyCompleted(requestSubjectId: string, profileId: string): Promise<boolean> {
  const query = new URLSearchParams({
    select: "status",
    request_subject_id: "eq." + requestSubjectId,
    profile_id: "eq." + profileId,
    limit: "1",
  })
  const progress = (await rows("teacher_result_progress?" + query.toString()))[0]
  return progress?.status === "completed"
}

async function updateProgress(requestSubjectId: string, profileId: string, completed = false) {
  const query = new URLSearchParams({
    select: "id,students_total,students_entered,status",
    request_subject_id: "eq." + requestSubjectId,
    profile_id: "eq." + profileId,
    limit: "1",
  })
  const existing = (await rows("teacher_result_progress?" + query.toString()))[0]
  const countQuery = new URLSearchParams({
    select: "id",
    request_subject_id: "eq." + requestSubjectId,
    profile_id: "eq." + profileId,
  })
  const countResponse = await db("teacher_result_entries?" + countQuery.toString(), { headers: { Prefer: "count=exact" } })
  if (!countResponse.ok) throw new Error("Could not count saved marks")
  const range = countResponse.headers.get("content-range") ?? ""
  const entered = Number(range.split("/")[1] ?? "0")
  const roster = await rows("result_request_students?select=id&request_subject_id=eq." + encodeURIComponent(requestSubjectId))
  const total = roster.length
  const patch = {
    students_total: total,
    students_entered: Number.isFinite(entered) ? entered : 0,
    status: completed ? "completed" : "in_progress",
    completed_at: completed ? new Date().toISOString() : null,
    updated_at: new Date().toISOString(),
  }
  if (existing) {
    await write("teacher_result_progress?id=eq." + existing.id, "PATCH", patch)
  } else {
    await write("teacher_result_progress", "POST", {
      request_subject_id: requestSubjectId,
      profile_id: profileId,
      ...patch,
    })
  }
  return { entered: Number.isFinite(entered) ? entered : 0, total }
}


async function handleSaveMarksBulk(body: Record<string, unknown>, profileId: string): Promise<Response> {
  const requestSubjectId = String(body.requestSubjectId ?? "");
  const rawEntries = Array.isArray(body.entries) ? body.entries : [];
  if (!/^[0-9a-f-]{36}$/i.test(requestSubjectId) || rawEntries.length < 1 || rawEntries.length > 500) return json({ error: "Chagua ombi sahihi na ingiza alama za wanafunzi 1 hadi 500." }, 400);
  const assigned = await assignedSubject(requestSubjectId, profileId);
  if (!assigned) return json({ error: "Huna ruhusa ya kuingiza alama kwenye somo hili." }, 403);
  if (await subjectAlreadyCompleted(requestSubjectId, profileId)) return json({ error: "Somo tayari limewasilishwa kwa Secretary; uhariri wa alama umefungwa." }, 409);
  const requestRows = await rows("result_requests?select=id,status,workflow_status,max_marks&id=eq." + encodeURIComponent(assigned.request_id) + "&limit=1");
  const request = requestRows[0];
  if (!request || request.status !== "open" || String(request.workflow_status ?? "open") !== "open") return json({ error: "Uingizaji wa alama umefungwa baada ya kuwasilisha mtihani kwa uhakiki." }, 409);
  const roster = await rows("result_request_students?select=student_id,student_number,student_name&request_subject_id=eq." + encodeURIComponent(requestSubjectId));
  const rosterMap = new Map(roster.map((item: any) => [String(item.student_id), item]));
  const seen = new Set<string>();
  const payload = [];
  const maxMarks = Number(request.max_marks ?? 100);
  for (const raw of rawEntries) {
    const item = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
    const studentId = String(item.studentId ?? "");
    const isAbs = item.isAbs === true;
    const marks = isAbs ? 0 : Number(item.marks);
    if (!studentId || (!isAbs && (!Number.isFinite(marks) || marks < 0 || marks > maxMarks))) return json({ error: "Alama lazima ziwe kati ya 0 na " + maxMarks + " au weka ABS. Hakuna kilichohifadhiwa." }, 400);
    if (seen.has(studentId)) return json({ error: "Mwanafunzi amejirudia kwenye orodha ya alama." }, 400);
    seen.add(studentId);
    const student = rosterMap.get(studentId);
    if (!student) return json({ error: "Mwanafunzi hayupo kwenye orodha rasmi ya mtihani. Hakuna kilichohifadhiwa." }, 403);
    payload.push({ request_subject_id: requestSubjectId, profile_id: profileId, student_id: studentId, student_number: String(student.student_number), student_name: String(student.student_name), marks, is_abs: isAbs, updated_at: new Date().toISOString() });
  }
  const query = new URLSearchParams({ on_conflict: "request_subject_id,student_number" });
  await write("teacher_result_entries?" + query.toString(), "POST", payload, "resolution=merge-duplicates,return=minimal");
  const progress = await updateProgress(requestSubjectId, profileId);
  if (body.silent !== true) {
    try {
      await notifySecretary(
        "Alama mpya zimehifadhiwa",
        "Mwalimu amehifadhi alama " + payload.length + " za somo " + assigned.subject_name + ". Jumla iliyohifadhiwa sasa ni " + progress.entered + "/" + progress.total + ".",
        "teacher_marks_saved",
        { requestId: assigned.request_id, requestSubjectId, teacherProfileId: profileId, savedNow: payload.length, studentsEntered: progress.entered, studentsTotal: progress.total },
      );
    } catch (error) {
      console.error("Secretary notification after mark save failed", error instanceof Error ? error.message : "unknown");
    }
  }
  return json({ ok: true, saved: payload.length, studentsEntered: progress.entered, studentsTotal: progress.total });
}
async function handleClearMark(body: Record<string, unknown>, profileId: string): Promise<Response> {
  const requestSubjectId = String(body.requestSubjectId ?? "");
  const studentId = String(body.studentId ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(requestSubjectId) || !/^[0-9a-f-]{36}$/i.test(studentId)) {
    return json({ error: "Taarifa za mwanafunzi si sahihi." }, 400);
  }
  if (!await assignedSubject(requestSubjectId, profileId)) return json({ error: "Huna ruhusa ya kuhariri somo hili." }, 403);
  if (await subjectAlreadyCompleted(requestSubjectId, profileId)) return json({ error: "Somo tayari limewasilishwa; uhariri umefungwa." }, 409);
  const roster = await rows("result_request_students?select=student_id&request_subject_id=eq." + encodeURIComponent(requestSubjectId) + "&student_id=eq." + encodeURIComponent(studentId) + "&limit=1");
  if (!roster.length) return json({ error: "Mwanafunzi hayupo kwenye orodha ya somo hili." }, 403);
  await db("teacher_result_entries?request_subject_id=eq." + encodeURIComponent(requestSubjectId) + "&profile_id=eq." + encodeURIComponent(profileId) + "&student_id=eq." + encodeURIComponent(studentId), { method: "DELETE" });
  const progress = await updateProgress(requestSubjectId, profileId);
  return json({ ok: true, studentsEntered: progress.entered, studentsTotal: progress.total });
}
async function handleTeacherPerformance(profileId: string): Promise<Response> {
  const progress = await rows("teacher_result_progress?select=request_subject_id,students_total,students_entered,status,completed_at,updated_at&profile_id=eq." + encodeURIComponent(profileId) + "&order=updated_at.desc&limit=500");
  const ids = progress.map((item: any) => String(item.request_subject_id));
  const assigned = ids.length ? await rows("result_request_subjects?select=id,request_id,subject_name&assigned_profile_id=eq." + encodeURIComponent(profileId) + "&id=in.(" + ids.map(encodeURIComponent).join(",") + ")") : [];
  const requestIds = [...new Set(assigned.map((item: any) => String(item.request_id)))];
  const requests = requestIds.length ? await rows("result_requests?select=id,title,exam_type,form,year,due_at,workflow_status,created_at&id=in.(" + requestIds.map(encodeURIComponent).join(",") + ")") : [];
  const tasks = assigned.map((item: any) => {
    const p = progress.find((x: any) => x.request_subject_id === item.id) ?? {};
    const r = requests.find((x: any) => x.id === item.request_id) ?? {};
    const total = Number(p.students_total ?? 0), entered = Number(p.students_entered ?? 0), complete = p.status === "completed";
    const late = Boolean(r.due_at && Date.parse(r.due_at) < Date.now() && !complete);
    return { requestSubjectId: item.id, subject: item.subject_name, title: r.title ?? "Mtihani", examType: r.exam_type ?? "", form: r.form ?? "", year: r.year ?? "", dueAt: r.due_at ?? null, status: p.status ?? "in_progress", total, entered, percent: total > 0 ? Math.min(100, Math.round(entered / total * 100)) : 0, completedAt: p.completed_at ?? null, late };
  });
  const completed = tasks.filter((x: any) => x.status === "completed").length;
  const totalStudents = tasks.reduce((sum: number, x: any) => sum + x.total, 0), enteredStudents = tasks.reduce((sum: number, x: any) => sum + x.entered, 0);
  return json({ metrics: { tasks: tasks.length, completed, pending: tasks.length - completed, late: tasks.filter((x: any) => x.late).length, completionRate: tasks.length ? Math.round(completed / tasks.length * 100) : 0, marksCompletionRate: totalStudents ? Math.round(enteredStudents / totalStudents * 100) : 0 }, tasks });
}

async function handleSaveMark(body: Record<string, unknown>, profileId: string): Promise<Response> {
  const entry = body.entry && typeof body.entry === "object" ? body.entry as Record<string, unknown> : {}
  const requestSubjectId = String(entry.requestSubjectId ?? "")
  const studentId = String(entry.studentId ?? "")
  const marks = Number(entry.marks)
  if (!/^[0-9a-f-]{36}$/i.test(studentId) || !Number.isFinite(marks) || marks < 0) {
    return json({ error: "Chagua mwanafunzi kwenye orodha na weka alama zisizo hasi." }, 400)
  }
  const assigned = await assignedSubject(requestSubjectId, profileId)
  if (!assigned) return json({ error: "Huna ruhusa ya kuingiza alama kwenye somo hili." }, 403)
  if (await subjectAlreadyCompleted(requestSubjectId, profileId)) return json({ error: "Somo tayari limewasilishwa kwa Secretary; uhariri wa alama umefungwa." }, 409)
  const roster = await rows("result_request_students?select=student_id,student_number,student_name&request_subject_id=eq." + encodeURIComponent(requestSubjectId) + "&student_id=eq." + encodeURIComponent(studentId) + "&limit=1")
  if (!roster[0]) return json({ error: "Mwanafunzi hayupo kwenye orodha ya ombi hili." }, 403)
  const studentNumber = String(roster[0].student_number)
  const studentName = String(roster[0].student_name)
  const requestRows = await rows("result_requests?select=id,status,workflow_status,max_marks&id=eq." + encodeURIComponent(assigned.request_id) + "&limit=1")
  if (!requestRows[0] || requestRows[0].status !== "open" || String(requestRows[0].workflow_status ?? "open") !== "open") return json({ error: "Ombi hili limefungwa kwa mabadiliko ya alama." }, 409)
  if (marks > Number(requestRows[0].max_marks ?? 100)) return json({ error: "Alama zimezidi kiwango cha juu cha mtihani." }, 400)

  const upsertQuery = new URLSearchParams({ on_conflict: "request_subject_id,student_number" })
  await write(
    "teacher_result_entries?" + upsertQuery.toString(),
    "POST",
    {
      request_subject_id: requestSubjectId,
      profile_id: profileId,
      student_id: studentId || null,
      student_number: studentNumber,
      student_name: studentName,
      marks,
      updated_at: new Date().toISOString(),
    },
    "resolution=merge-duplicates,return=minimal",
  )
  const progress = await updateProgress(requestSubjectId, profileId)
  try {
    await notifySecretary(
      "Alama mpya zimehifadhiwa",
      "Mwalimu amehifadhi alama ya mwanafunzi mmoja katika somo " + assigned.subject_name + ". Jumla iliyohifadhiwa sasa ni " + progress.entered + "/" + progress.total + ".",
      "teacher_marks_saved",
      { requestId: assigned.request_id, requestSubjectId, teacherProfileId: profileId, savedNow: 1, studentsEntered: progress.entered, studentsTotal: progress.total },
    );
  } catch (error) {
    console.error("Secretary notification after mark save failed", error instanceof Error ? error.message : "unknown");
  }
  return json({ ok: true })
}

async function handleComplete(body: Record<string, unknown>, profileId: string): Promise<Response> {
  const requestSubjectId = String(body.requestSubjectId ?? "")
  const assigned = await assignedSubject(requestSubjectId, profileId)
  if (!assigned) return json({ error: "Huna ruhusa ya kukamilisha somo hili." }, 403)
  const requestRows = await rows("result_requests?select=id,status,workflow_status&id=eq." + encodeURIComponent(assigned.request_id) + "&limit=1")
  if (!requestRows[0] || requestRows[0].status !== "open" || String(requestRows[0].workflow_status ?? "open") !== "open") return json({ error: "Ombi hili limefungwa kwa uwasilishaji." }, 409)
  if (await subjectAlreadyCompleted(requestSubjectId, profileId)) return json({ ok: true, alreadyCompleted: true })
  const roster = await rows("result_request_students?select=student_id&request_subject_id=eq." + encodeURIComponent(requestSubjectId))
  const marks = await rows("teacher_result_entries?select=student_id&request_subject_id=eq." + encodeURIComponent(requestSubjectId) + "&profile_id=eq." + encodeURIComponent(profileId))
  const rosterIds = new Set(roster.map((item: any) => String(item.student_id)))
  const markedIds = new Set(marks.map((item: any) => String(item.student_id)))
  const missing = [...rosterIds].filter((id) => !markedIds.has(id))
  if (!rosterIds.size || missing.length > 0 || markedIds.size !== rosterIds.size) {
    return json({ error: "Huwezi kuwasilisha. Hakikisha kila mwanafunzi kwenye orodha rasmi ana alama iliyohifadhiwa." }, 409)
  }
  await updateProgress(requestSubjectId, profileId, true)
  await notifySecretary(
    "Mwalimu amekamilisha somo",
    "Somo " + assigned.subject_name + " limekamilishwa na mwalimu.",
    "subject_completed",
    { requestId: assigned.request_id, requestSubjectId, teacherProfileId: profileId },
  )
  return json({ ok: true })
}


async function uploadProfileImage(dataUrl: string, profileId: string): Promise<string> {
  if (!SUPABASE_URL || !SERVICE_KEY) throw new Error("Supabase Storage haijasanidiwa.");
  if (typeof dataUrl !== "string" || dataUrl.length > 7_000_000) throw new Error("Picha ni kubwa mno.");
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  if (!match) throw new Error("Chagua picha ya JPEG, PNG au WebP.");
  const mime = match[1];
  const raw = atob(match[2]);
  if (raw.length > 5 * 1024 * 1024) throw new Error("Picha isizidi MB 5.");
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
  const objectPath = encodeURIComponent(profileId) + "/" + crypto.randomUUID() + "." + ext;
  const uploadUrl = SUPABASE_URL.replace(/\/$/, "") + "/storage/v1/object/teacher-avatars/" + objectPath;
  const response = await fetch(uploadUrl, {
    method: "POST",
    headers: {
      "Authorization": "Bearer " + SERVICE_KEY,
      "apikey": SERVICE_KEY,
      "Content-Type": mime,
      "x-upsert": "true",
      "Cache-Control": "3600",
    },
    body: bytes,
  });
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 300);
    console.error("Supabase Storage upload failed", response.status, detail);
    throw new Error("Kushindwa kuhifadhi picha kwenye Supabase Storage (" + response.status + "): " + detail);
  }
  return SUPABASE_URL.replace(/\/$/, "") + "/storage/v1/object/public/teacher-avatars/" + objectPath;
}

async function handleTeachingPreferences(profileId: string, body?: Record<string, unknown>, save = false): Promise<Response> {
  const profile = (await rows("profiles?select=id,self_selected_subject_ids,self_selected_form_ids&id=eq." + encodeURIComponent(profileId) + "&limit=1"))[0];
  if (!profile) return json({ error: "Akaunti ya mwalimu haipatikani." }, 404);
  const [subjects, forms] = await Promise.all([
    rows("subjects?select=id,name&order=name.asc&limit=500"),
    rows("forms?select=id,name&order=name.asc&limit=100"),
  ]);
  let subjectIds = Array.isArray(profile.self_selected_subject_ids) ? profile.self_selected_subject_ids.map(String) : [];
  let formIds = Array.isArray(profile.self_selected_form_ids) ? profile.self_selected_form_ids.map(String) : [];
  if (save) {
    const requestedSubjects = Array.isArray(body?.subjectIds) ? [...new Set(body.subjectIds.map(String))] : [];
    const requestedForms = Array.isArray(body?.formIds) ? [...new Set(body.formIds.map(String))] : [];
    if (requestedSubjects.length > 30 || requestedForms.length > 4) return json({ error: "Idadi ya masomo au vidato imezidi kiwango kinachoruhusiwa." }, 400);
    const validSubjects = new Set(subjects.map((item: any) => String(item.id)));
    const validForms = new Set(forms.map((item: any) => String(item.id)));
    if (requestedSubjects.some((id: string) => !validSubjects.has(id)) || requestedForms.some((id: string) => !validForms.has(id))) {
      return json({ error: "Kuna somo au kidato kisichotambulika. Chagua kutoka kwenye orodha." }, 400);
    }
    subjectIds = requestedSubjects;
    formIds = requestedForms;
    await write("profiles?id=eq." + encodeURIComponent(profileId), "PATCH", {
      self_selected_subject_ids: subjectIds,
      self_selected_form_ids: formIds,
    });
  }
  return json({
    subjects: subjects.map((item: any) => ({ id: String(item.id), name: String(item.name) })),
    forms: forms.map((item: any) => ({ id: String(item.id), name: String(item.name) })),
    selectedSubjectIds: subjectIds,
    selectedFormIds: formIds,
  });
}

async function handleUpdateProfile(body: Record<string, unknown>, profileId: string): Promise<Response> {
  const patch: Record<string, unknown> = {};
  if (body.fullName !== undefined) {
    const fullName = String(body.fullName).trim();
    if (!fullName || fullName.length > 180) return json({ error: "Jina lazima liwe na herufi 1–180." }, 400);
    patch.full_name = fullName;
  }
  if (body.bio !== undefined) {
    const bio = String(body.bio).trim();
    if (bio.length > 1000) return json({ error: "Maelezo yasizidi herufi 1000." }, 400);
    patch.bio = bio;
  }
  if (body.imageBase64 !== undefined) {
    try {
      patch.image_url = await uploadProfileImage(String(body.imageBase64), profileId);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Image upload failed";
      return json({ error: message }, 400);
    }
  }
  if (Object.keys(patch).length === 0) return json({ error: "Hakuna taarifa za kubadilisha." }, 400);
  const updated = await write(
    "profiles?id=eq." + encodeURIComponent(profileId) + "&select=id,full_name,role,subject,bio,image_url",
    "PATCH",
    patch,
    "return=representation",
  );
  const profile = Array.isArray(updated) ? updated[0] : null;
  if (!profile) return json({ error: "Akaunti ya mwalimu haipatikani." }, 404);
  return json({ ok: true, teacher: profile });
}


async function handleChangePin(body: Record<string, unknown>, profileId: string): Promise<Response> {
  const currentPin = typeof body.currentPin === "string" ? body.currentPin : "";
  const newPin = typeof body.newPin === "string" ? body.newPin : "";
  if (!/^\d{4}$/.test(currentPin) || !/^\d{4}$/.test(newPin)) return json({ error: "PIN lazima iwe na tarakimu nne." }, 400);
  if (currentPin === newPin) return json({ error: "PIN mpya lazima iwe tofauti na ya sasa." }, 400);
  const own = await rows("teacher_credentials?select=profile_id,pin_salt,pin_hash,iterations&profile_id=eq." + encodeURIComponent(profileId) + "&is_active=eq.true");
  if (own.length !== 1) return json({ error: "Akaunti haina PIN moja hai inayotambulika. Wasiliana na Secretary." }, 409);
  const credential = own[0];
  const iterations = Number(credential.iterations ?? DEFAULT_ITERATIONS);
  if (iterations < PIN_ITERATIONS_MIN || iterations > PIN_ITERATIONS_MAX) return json({ error: "Mipangilio ya PIN si sahihi. Wasiliana na Secretary." }, 500);
  const currentHash = await derivePinHash(currentPin, fromHex(String(credential.pin_salt)), iterations);
  if (!safeEqual(currentHash, String(credential.pin_hash))) return json({ error: "PIN ya sasa si sahihi." }, 401);
  const active = await rows("teacher_credentials?select=profile_id,pin_salt,pin_hash,iterations&is_active=eq.true");
  for (const item of active) {
    if (String(item.profile_id) === profileId) continue;
    const rounds = Number(item.iterations ?? DEFAULT_ITERATIONS);
    if (rounds < PIN_ITERATIONS_MIN || rounds > PIN_ITERATIONS_MAX) continue;
    const candidate = await derivePinHash(newPin, fromHex(String(item.pin_salt)), rounds);
    if (safeEqual(candidate, String(item.pin_hash))) return json({ error: "PIN hiyo tayari inatumiwa na akaunti nyingine. Chagua PIN tofauti." }, 409);
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const pinHash = await derivePinHash(newPin, salt, DEFAULT_ITERATIONS);
  await write("teacher_credentials?profile_id=eq." + encodeURIComponent(profileId) + "&is_active=eq.true", "PATCH", {
    pin_salt: hex(salt), pin_hash: pinHash, iterations: DEFAULT_ITERATIONS
  });
  return json({ ok: true });
}


async function academicGroupMember(groupId: string, profileId: string): Promise<any | null> {
  if (!/^[0-9a-f-]{36}$/i.test(groupId)) return null;
  const found = await rows("academic_group_members?select=group_id,profile_id,member_role&group_id=eq." +
    encodeURIComponent(groupId) + "&profile_id=eq." + encodeURIComponent(profileId) + "&limit=1");
  return found[0] ?? null;
}

async function handleAcademicHub(profileId: string): Promise<Response> {
  const memberships = await rows("academic_group_members?select=group_id,member_role&profile_id=eq." +
    encodeURIComponent(profileId) + "&limit=200");
  const groupIds = [...new Set(memberships.map((item) => String(item.group_id)))];
  const [subjects, notices] = await Promise.all([
    rows("subjects?select=id,name&order=name.asc&limit=500"),
    rows("academic_notices?select=id,title,body,published_at,expires_at,created_by&order=published_at.desc&limit=100"),
  ]);
  if (!groupIds.length) return json({ subjects, groups: [], resources: [], lessonPlans: [], assessments: [], notices });
  const [groups, members, resources, lessonPlans, assessments] = await Promise.all([
    rows("academic_subject_groups?select=id,subject_id,title,description,created_by,created_at&id=" + inFilter(groupIds) + "&order=updated_at.desc&limit=200"),
    rows("academic_group_members?select=group_id,profile_id,member_role&group_id=" + inFilter(groupIds) + "&limit=2000"),
    rows("academic_resources?select=id,group_id,uploaded_by,title,description,resource_type,resource_url,created_at&group_id=" + inFilter(groupIds) + "&order=created_at.desc&limit=500"),
    rows("academic_lesson_plans?select=id,group_id,created_by,title,topic,objectives,content,lesson_date,duration_minutes,status,created_at&group_id=" + inFilter(groupIds) + "&order=created_at.desc&limit=500"),
    rows("academic_assessments?select=id,group_id,created_by,title,assessment_type,instructions,due_at,max_score,status,created_at&group_id=" + inFilter(groupIds) + "&order=created_at.desc&limit=500"),
  ]);
  const assessmentIds = assessments.map((item) => String(item.id));
  const assessmentQuestions: any[] = [];
  // Keep each REST query small enough for URL/proxy limits, and page through
  // every question so large assessment groups do not silently lose answer rows.
  const assessmentIdChunkSize = 40;
  const questionPageSize = 1000;
  for (let i = 0; i < assessmentIds.length; i += assessmentIdChunkSize) {
    const chunk = assessmentIds.slice(i, i + assessmentIdChunkSize);
    const basePath = "academic_assessment_questions?select=id,assessment_id,question_number,question_text,question_type,options,answer_key,marks&assessment_id=" + inFilter(chunk) + "&order=assessment_id.asc,question_number.asc";
    for (let offset = 0; ; offset += questionPageSize) {
      const page = await rows(basePath + "&limit=" + questionPageSize + "&offset=" + offset);
      assessmentQuestions.push(...page);
      if (page.length < questionPageSize) break;
    }
  }
  for (const assessment of assessments) {
    assessment.questions = assessmentQuestions.filter((question) => String(question.assessment_id) === String(assessment.id));
  }
  const profileIds = [...new Set(members.map((item) => String(item.profile_id)))];
  const profiles = profileIds.length
    ? await rows("profiles?select=id,full_name,role,subject,image_url&id=" + inFilter(profileIds))
    : [];
  const groupRows = groups.map((group) => ({
    ...group,
    subject_name: subjects.find((subject) => String(subject.id) === String(group.subject_id))?.name ?? "Somo",
    members: members.filter((member) => String(member.group_id) === String(group.id)).map((member) => ({
      ...member,
      full_name: profiles.find((person) => String(person.id) === String(member.profile_id))?.full_name ?? "Mwalimu",
    })),
  }));
  return json({ subjects, groups: groupRows, resources, lessonPlans, assessments, notices });
}

async function handleCreateAcademicGroup(body: Record<string, unknown>, profileId: string): Promise<Response> {
  const subjectId = String(body.subjectId ?? "");
  const title = String(body.title ?? "").trim();
  const description = String(body.description ?? "").trim().slice(0, 1000);
  if (!/^[0-9a-f-]{36}$/i.test(subjectId) || title.length < 2 || title.length > 100) {
    return json({ error: "Jina la kundi au somo si sahihi." }, 400);
  }
  const subject = (await rows("subjects?select=id&id=eq." + encodeURIComponent(subjectId) + "&limit=1"))[0];
  if (!subject) return json({ error: "Somo halijatambuliwa." }, 404);
  const created = await write("academic_subject_groups", "POST", {
    subject_id: subjectId, title, description, created_by: profileId,
  }, "return=representation");
  const group = Array.isArray(created) ? created[0] : created;
  if (!group?.id) throw new Error("Academic group creation failed");
  await write("academic_group_members", "POST", {
    group_id: group.id, profile_id: profileId, member_role: "admin",
  });
  return json({ group: { ...group, subject_name: String((await rows("subjects?select=name&id=eq." + encodeURIComponent(subjectId) + "&limit=1"))[0]?.name ?? "Somo"), members: [] } });
}

async function handleAddAcademicMember(body: Record<string, unknown>, profileId: string): Promise<Response> {
  const groupId = String(body.groupId ?? "");
  const targetId = String(body.profileId ?? "");
  const actor = await academicGroupMember(groupId, profileId);
  if (!actor || actor.member_role !== "admin") return json({ error: "Ni msimamizi wa kundi pekee anayeweza kuongeza mwalimu." }, 403);
  if (!/^[0-9a-f-]{36}$/i.test(targetId)) return json({ error: "Akaunti ya mwalimu si sahihi." }, 400);
  const active = await activeTeacherIds([targetId]);
  if (!active.includes(targetId)) return json({ error: "Mwalimu huyu hana akaunti hai ya MWISECO." }, 404);
  await write("academic_group_members?on_conflict=group_id,profile_id", "POST", {
    group_id: groupId, profile_id: targetId, member_role: "member",
  }, "resolution=merge-duplicates,return=minimal");
  return json({ ok: true });
}

async function handleCreateAcademicResource(body: Record<string, unknown>, profileId: string): Promise<Response> {
  const groupId = String(body.groupId ?? "");
  if (!await academicGroupMember(groupId, profileId)) return json({ error: "Huna ruhusa kwenye kundi hili." }, 403);
  const title = String(body.title ?? "").trim();
  const url = String(body.url ?? "").trim();
  const description = String(body.description ?? "").trim().slice(0, 1000);
  const type = String(body.resourceType ?? "link");
  if (title.length < 2 || title.length > 160 || !/^https:\/\//i.test(url) || url.length > 2048 ||
      !["link", "video", "document"].includes(type)) return json({ error: "Jina, aina au kiungo cha nyenzo si sahihi. Tumia kiungo salama cha HTTPS." }, 400);
  const saved = await write("academic_resources", "POST", {
    group_id: groupId, uploaded_by: profileId, title, description, resource_type: type, resource_url: url,
  }, "return=representation");
  return json({ resource: Array.isArray(saved) ? saved[0] : saved });
}

async function handleCreateLessonPlan(body: Record<string, unknown>, profileId: string): Promise<Response> {
  const groupId = String(body.groupId ?? "");
  if (!await academicGroupMember(groupId, profileId)) return json({ error: "Huna ruhusa kwenye kundi hili." }, 403);
  const title = String(body.title ?? "").trim();
  const topic = String(body.topic ?? "").trim().slice(0, 200);
  const content = String(body.content ?? "").trim();
  const objectives = Array.isArray(body.objectives) ? body.objectives.map(String).map((item) => item.trim()).filter(Boolean).slice(0, 12) : [];
  const date = String(body.lessonDate ?? "").trim();
  const duration = Number(body.durationMinutes ?? 40);
  if (title.length < 2 || title.length > 160 || content.length < 2 || content.length > 12000 ||
      !Number.isInteger(duration) || duration < 10 || duration > 240 ||
      (date && !/^\d{4}-\d{2}-\d{2}$/.test(date))) {
    return json({ error: "Taarifa za andalio la somo si sahihi." }, 400);
  }
  const saved = await write("academic_lesson_plans", "POST", {
    group_id: groupId, created_by: profileId, title, topic, objectives, content,
    lesson_date: date || null, duration_minutes: duration, status: "published",
  }, "return=representation");
  return json({ lessonPlan: Array.isArray(saved) ? saved[0] : saved });
}

async function handleCreateAssessment(body: Record<string, unknown>, profileId: string): Promise<Response> {
  const groupId = String(body.groupId ?? "");
  if (!await academicGroupMember(groupId, profileId)) return json({ error: "Huna ruhusa kwenye kundi hili." }, 403);
  const title = String(body.title ?? "").trim();
  const type = String(body.assessmentType ?? "");
  const instructions = String(body.instructions ?? "").trim().slice(0, 6000);
  const dueAt = String(body.dueAt ?? "").trim();
  const questions = Array.isArray(body.questions) ? body.questions : [];
  if (title.length < 2 || title.length > 160 || !["quiz", "test", "exam", "assignment"].includes(type) ||
      (dueAt && !Number.isFinite(Date.parse(dueAt))) || questions.length < 1 || questions.length > 200) {
    return json({ error: "Taarifa za tathmini hazijakamilika. Ongeza angalau swali moja." }, 400);
  }
  const normalized: Array<{question_text:string;question_type:string;options:string[];answer_key:string;marks:number}> = [];
  let totalMarks = 0;
  for (const [index, raw] of questions.entries()) {
    const item = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
    const questionText = String(item.questionText ?? "").trim();
    const questionType = String(item.questionType ?? "");
    const options = Array.isArray(item.options)
      ? item.options.map((option) => String(option).trim()).filter(Boolean).slice(0, 6)
      : [];
    const answerKey = String(item.answerKey ?? "").trim();
    const marks = Number(item.marks);
    if (questionText.length < 2 || questionText.length > 3000 ||
        !["multiple_choice", "short_answer", "true_false"].includes(questionType) ||
        !Number.isFinite(marks) || marks <= 0 || marks > 1000 || answerKey.length > 3000) {
      return json({ error: "Kuna taarifa zisizo sahihi kwenye swali " + (index + 1) + "." }, 400);
    }
    if (questionType === "multiple_choice" && (options.length < 2 || !options.includes(answerKey))) {
      return json({ error: "Swali " + (index + 1) + " linahitaji chaguo 2 hadi 6 na jibu sahihi lichaguliwe." }, 400);
    }
    if (questionType === "true_false" && !["Kweli", "Si kweli"].includes(answerKey)) {
      return json({ error: "Chagua jibu sahihi la swali " + (index + 1) + "." }, 400);
    }
    totalMarks += marks;
    normalized.push({ question_text: questionText, question_type: questionType, options: questionType === "short_answer" ? [] : (questionType === "true_false" ? ["Kweli", "Si kweli"] : options), answer_key: answerKey, marks });
  }
  if (!Number.isFinite(totalMarks) || totalMarks <= 0 || totalMarks > 10000) {
    return json({ error: "Jumla ya alama za maswali lazima iwe kati ya 0 na 10,000." }, 400);
  }
  const saved = await write("rpc/create_academic_assessment_with_questions", "POST", {
    p_assessment: {
      group_id: groupId, created_by: profileId, title, assessment_type: type,
      instructions, due_at: dueAt || "", max_score: totalMarks,
    },
    p_questions: normalized,
  }, "return=representation");
  return json(saved);
}

async function handleCreateAcademicNotice(body: Record<string, unknown>, profileId: string): Promise<Response> {
  const profile = (await rows("profiles?select=role&id=eq." + encodeURIComponent(profileId) + "&limit=1"))[0];
  const role = String(profile?.role ?? "").trim().toLowerCase();
  if (!["head academic teacher", "mkuu wa shule"].includes(role)) {
    return json({ error: "Ubao wa matangazo ya shule unasimamiwa na Mkuu wa Shule au Head Academic Teacher." }, 403);
  }
  const title = String(body.title ?? "").trim();
  const content = String(body.body ?? "").trim();
  const expiresAt = String(body.expiresAt ?? "").trim();
  if (title.length < 2 || title.length > 160 || content.length < 2 || content.length > 6000 ||
      (expiresAt && !Number.isFinite(Date.parse(expiresAt)))) return json({ error: "Tangazo halijakamilika au tarehe si sahihi." }, 400);
  const saved = await write("academic_notices", "POST", {
    created_by: profileId, title, body: content, expires_at: expiresAt || null,
  }, "return=representation");
  return json({ notice: Array.isArray(saved) ? saved[0] : saved });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders })
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405)
  if (!SUPABASE_URL || !SERVICE_KEY) return json({ error: "Server credentials are not configured" }, 500)

  try {
    let body: Record<string, unknown>
    try { body = await req.json() } catch { return json({ error: "Invalid request body" }, 400) }
    const action = String(body.action ?? "")
    if (action === "login") return await handleLogin(body, req)

    const token = req.headers.get("x-teacher-session") ?? ""
    const tokenHash = /^[a-f0-9]{64}$/i.test(token) ? await sha256(token) : ""
    if (action === "logout") {
      if (tokenHash) await db("teacher_sessions?token_hash=eq." + tokenHash, { method: "DELETE" })
      return json({ ok: true })
    }

    const session = await getSession(token, true)
    if (!session) return json({ error: "Session imeisha. Ingia tena." }, 401)

    if (action === "dashboard") return await handleDashboard(session.profileId)
    if (action === "subject_roster") return await handleSubjectRoster(session.profileId)
    if (action === "add_subject_student") return await handleAddSubjectStudent(body, session.profileId)
    if (action === "remove_subject_student") return await handleRemoveSubjectStudent(body, session.profileId)
    if (action === "list_subject_approvals") return await handleListSubjectApprovals(session.profileId)
    if (action === "review_student_subject") return await handleReviewStudentSubject(body, session.profileId)
    if (action === "academic_hub") return await handleAcademicHub(session.profileId)
    if (action === "create_academic_group") return await handleCreateAcademicGroup(body, session.profileId)
    if (action === "add_academic_group_member") return await handleAddAcademicMember(body, session.profileId)
    if (action === "create_academic_resource") return await handleCreateAcademicResource(body, session.profileId)
    if (action === "create_lesson_plan") return await handleCreateLessonPlan(body, session.profileId)
    if (action === "create_academic_assessment") return await handleCreateAssessment(body, session.profileId)
    if (action === "create_academic_notice") return await handleCreateAcademicNotice(body, session.profileId)
    if (action === "chat_people") return await handleChatPeople(session.profileId)
    if (action === "chat_list") return await handleChatList(session.profileId, body.includeHidden === true)
    if (action === "hide_chat") return await handleHideChat(body, session.profileId, true)
    if (action === "restore_chat") return await handleHideChat(body, session.profileId, false)
    if (action === "create_direct_chat") return await handleCreateDirectChat(body, session.profileId)
    if (action === "create_chat_group") return await handleCreateChatGroup(body, session.profileId)
    if (action === "chat_messages") return await handleChatMessages(body, session.profileId)
    if (action === "send_chat_message") return await handleSendChatMessage(body, session.profileId)
    if (action === "edit_chat_message") return await handleEditChatMessage(body, session.profileId)
    if (action === "delete_chat_message") return await handleDeleteChatMessage(body, session.profileId)
    if (action === "react_chat_message") return await handleChatReaction(body, session.profileId)
    if (action === "pin_chat_message") return await handlePinChatMessage(body, session.profileId)
    if (action === "search_chat_messages") return await handleSearchChat(body, session.profileId)
    if (action === "forward_chat_message") return await handleForwardChatMessage(body, session.profileId)
    if (action === "upload_chat_attachment") return await handleUploadChatAttachment(body, session.profileId)
    if (action === "mark_chat_read") return await handleMarkChatRead(body, session.profileId)
    if (action === "staff_messages") return await handleStaffMessages(session.profileId)
    if (action === "send_staff_message") return await handleSendStaffMessage(body, session.profileId)
    if (action === "read_staff_message") return await handleReadStaffMessage(body, session.profileId)
    if (action === "read_staff_notification") return await handleStaffNotificationRead(body, session.profileId)
    if (action === "read_notification") return await handleReadNotification(body, session.profileId)
    if (action === "delete_read_notification") return await handleDeleteReadNotification(body, session.profileId)
    if (action === "delete_all_read_notifications") return await handleDeleteAllReadNotifications(session.profileId)
    if (action === "push_config") {
      const configured = vapidConfigurationIsValid()
      return json({ configured, publicKey: configured ? VAPID_PUBLIC_KEY : "" })
    }
    if (action === "push_test") return await handlePushTest(session.profileId)
    if (action === "push_subscribe") return await handlePushSubscription(body, session.profileId)
    if (action === "push_unsubscribe") return await handlePushUnsubscribe(body, session.profileId)
    if (action === "teaching_preferences") return await handleTeachingPreferences(session.profileId)
    if (action === "save_teaching_preferences") return await handleTeachingPreferences(session.profileId, body, true)
    if (action === "update_profile") return await handleUpdateProfile(body, session.profileId)
    if (action === "change_pin") return await handleChangePin(body, session.profileId)
    if (action === "save_mark") return await handleSaveMark(body, session.profileId)
    if (action === "save_marks_bulk") return await handleSaveMarksBulk(body, session.profileId)
    if (action === "clear_mark") return await handleClearMark(body, session.profileId)
    if (action === "teacher_performance") return await handleTeacherPerformance(session.profileId)
    if (action === "complete_subject") return await handleComplete(body, session.profileId)
    return json({ error: "Unsupported action" }, 400)
  } catch (error) {
    console.error("Teacher API error:", error instanceof Error ? error.message : "unknown")
    return json({ error: "Huduma haipatikani kwa sasa. Jaribu tena." }, 500)
  }
})
