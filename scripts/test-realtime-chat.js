/**
 * Verification test for Supabase Realtime couple chat channel and deduplication
 */
const { createClient } = require("@supabase/supabase-js")

const supabaseUrl = "https://nntxnflffwqisxttoaiw.supabase.co"
const supabaseKey = "sb_publishable_SGaGUqtHob0oMg-f1uXoxQ_Y1_zxQvP"

function mergeMessages(prev, incoming) {
  const result = [...prev]

  for (const newMsg of incoming) {
    const existingIndex = result.findIndex((m) => m.id === newMsg.id)
    if (existingIndex !== -1) {
      result[existingIndex] = { ...result[existingIndex], ...newMsg }
      continue
    }

    const optIndex = result.findIndex(
      (m) =>
        (m.id.startsWith("opt-") || m.id.startsWith("local-")) &&
        m.sender_id === newMsg.sender_id &&
        m.text === newMsg.text &&
        Math.abs(Number(m.created_at) - Number(newMsg.created_at)) < 10000,
    )

    if (optIndex !== -1) {
      result[optIndex] = newMsg
      continue
    }

    result.push(newMsg)
  }

  result.sort((a, b) => {
    const timeA = typeof a.created_at === "number" ? a.created_at : new Date(a.created_at).getTime()
    const timeB = typeof b.created_at === "number" ? b.created_at : new Date(b.created_at).getTime()
    return timeA - timeB
  })

  return result
}

async function run() {
  console.log("=== Testing Merge Logic ===")
  const user1 = "user-test-1"
  const user2 = "user-test-2"

  let user1Messages = []
  let user2Messages = []

  // 1. User 1 sends optimistic message
  const optMsg = {
    id: "opt-123456",
    couple_id: "couple-test",
    sender_id: user1,
    text: "Em an com chua?",
    type: "text",
    status: "sent",
    created_at: 1000,
  }
  user1Messages = mergeMessages(user1Messages, [optMsg])
  console.log("User 1 optimistic messages count:", user1Messages.length, user1Messages[0].id)

  // 2. Server saves and returns real DB message with different id
  const dbMsg = {
    id: "msg-db-999",
    couple_id: "couple-test",
    sender_id: user1,
    text: "Em an com chua?",
    type: "text",
    status: "sent",
    created_at: 1050,
  }

  // 3. Polling / HTTP response merges DB message into user 1
  user1Messages = mergeMessages(user1Messages, [dbMsg])
  console.log("User 1 after DB merge count:", user1Messages.length, user1Messages[0].id)
  if (user1Messages.length !== 1 || user1Messages[0].id !== "msg-db-999") {
    throw new Error("Merge failed to replace optimistic message!")
  }

  console.log("=== Testing Supabase Realtime Channel ===")
  const clientA = createClient(supabaseUrl, supabaseKey)
  const clientB = createClient(supabaseUrl, supabaseKey)

  const testRoomId = `test-room-${Date.now()}`
  const channelA = clientA.channel(`couple-chat:${testRoomId}`, {
    config: { broadcast: { self: false }, presence: { key: user1 } },
  })
  const channelB = clientB.channel(`couple-chat:${testRoomId}`, {
    config: { broadcast: { self: false }, presence: { key: user2 } },
  })

  let bReceivedMessage = false
  let bReceivedTyping = false
  let bReceivedHeart = false
  let bSawPartnerOnline = false

  channelB.on("broadcast", { event: "new_message" }, ({ payload }) => {
    console.log("Client B received new_message:", payload.message.text)
    user2Messages = mergeMessages(user2Messages, [payload.message])
    bReceivedMessage = true
  })

  channelB.on("broadcast", { event: "typing" }, ({ payload }) => {
    console.log("Client B received typing event:", payload)
    if (payload.userId === user1 && payload.isTyping === true) {
      bReceivedTyping = true
    }
  })

  channelB.on("broadcast", { event: "heart_received" }, ({ payload }) => {
    console.log("Client B received heart_received event:", payload)
    if (payload.senderId === user1) {
      bReceivedHeart = true
    }
  })

  channelB.on("presence", { event: "sync" }, () => {
    const state = channelB.presenceState()
    for (const key of Object.keys(state)) {
      if (key === user1) {
        bSawPartnerOnline = true
      }
      const presences = state[key]
      if (presences && presences.some((p) => p.userId === user1)) {
        bSawPartnerOnline = true
      }
    }
  })

  await new Promise((resolve) => {
    let aSub = false
    let bSub = false
    channelA.subscribe(async (status) => {
      if (status === "SUBSCRIBED") {
        await channelA.track({ userId: user1 })
        aSub = true
        if (aSub && bSub) resolve()
      }
    })
    channelB.subscribe(async (status) => {
      if (status === "SUBSCRIBED") {
        await channelB.track({ userId: user2 })
        bSub = true
        if (aSub && bSub) resolve()
      }
    })
  })

  console.log("Both clients subscribed to Supabase Realtime channel.")

  // Client A broadcasts typing
  await channelA.send({
    type: "broadcast",
    event: "typing",
    payload: { userId: user1, isTyping: true },
  })

  // Client A broadcasts heart
  await channelA.send({
    type: "broadcast",
    event: "heart_received",
    payload: { senderId: user1 },
  })

  // Client A broadcasts message
  await channelA.send({
    type: "broadcast",
    event: "new_message",
    payload: { message: dbMsg },
  })

  // Wait 1.5s for events
  await new Promise((r) => setTimeout(r, 1500))

  const finalState = channelB.presenceState()
  if (finalState[user1] || Object.values(finalState).some(arr => arr.some(p => p.userId === user1))) {
    bSawPartnerOnline = true
  }

  console.log("Verification results:", {
    bReceivedMessage,
    bReceivedTyping,
    bReceivedHeart,
    bSawPartnerOnline,
    user2MessagesCount: user2Messages.length,
  })

  if (!bReceivedMessage || !bReceivedTyping || !bReceivedHeart || !bSawPartnerOnline) {
    throw new Error("One or more realtime events failed to be received!")
  }

  await clientA.removeChannel(channelA)
  await clientB.removeChannel(channelB)

  console.log("ALL REALTIME TESTS PASSED SUCCESSFULLY!")
}

run().catch((err) => {
  console.error("Test failed:", err)
  process.exit(1)
})
