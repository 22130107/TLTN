"use client"

import { useState, useEffect, useCallback, useRef, createContext, createElement, useContext, type ReactNode } from "react"

import { useAuth } from "@/contexts/AuthContext"

import type { Couple, CoupleRequest } from "@/types/couple"

import {
  getCoupleFullStatus,
  sendCoupleRequest,
  acceptCoupleRequest,
  rejectCoupleRequest,
  cancelCoupleRequest,
  unpairCouple,
  updateAnniversaryDate,
} from "@/services/coupleService"

const CoupleContext = createContext<ReturnType<typeof useCoupleState> | null>(null)

export function CoupleProvider({ children }: { children: ReactNode }) {
  return createElement(CoupleContext.Provider, { value: useCoupleState() }, children)
}

export function useCouple() {
  const state = useContext(CoupleContext)
  if (!state) throw new Error("Missing CoupleProvider")
  return state
}

function useCoupleState() {
  const { user } = useAuth()

  const [couple, setCouple] = useState<Couple | null>(null)

  const [incomingRequests, setIncomingRequests] = useState<CoupleRequest[]>([])

  const [outgoingRequests, setOutgoingRequests] = useState<CoupleRequest[]>([])

  const [isLoading, setIsLoading] = useState<boolean>(true)

  const [error, setError] = useState<string | null>(null)

  const request = useRef(0)
  const [owner, setOwner] = useState<string>()
  const refresh = useCallback(async () => {
    const version = ++request.current
    if (!user?.id) {
      setCouple(null)

      setIncomingRequests([])

      setOutgoingRequests([])

      setIsLoading(false)

      return
    }

    try {

      const status = await getCoupleFullStatus(user.id)

      if (version !== request.current) return
      setOwner(user.id)
      setError(null)
      setCouple(status.couple)

      setIncomingRequests(status.incomingRequests)

      setOutgoingRequests(status.outgoingRequests)
    } catch (err: unknown) {
      if (version !== request.current) return

      setError(
        err instanceof Error ? err.message : "Không thể tải dữ liệu cặp đôi",
      )
    } finally {
      if (version === request.current) setIsLoading(false)
    }
  }, [user?.id])

  useEffect(() => {
    setIsLoading(!!user?.id)
    setError(null)
    setOwner(undefined)
    setCouple(null)
    setIncomingRequests([])
    setOutgoingRequests([])
    void refresh()
    const sync = () => {
      if (!document.hidden && user?.id) void refresh()
    }
    const timer = window.setInterval(sync, 30000)
    window.addEventListener("focus", sync)
    window.addEventListener("online", sync)
    return () => {
      request.current++
      window.clearInterval(timer)
      window.removeEventListener("focus", sync)
      window.removeEventListener("online", sync)
    }
  }, [refresh, user?.id])

  const sendRequest = async (targetUserId: string) => {
    if (!user?.id) throw new Error("Vui lòng đăng nhập trước khi ghép đôi")

    const res = await sendCoupleRequest(user.id, targetUserId)

    if (!res.success) {
      throw new Error(res.error || "Gửi lời mời thất bại")
    }

    await refresh()

    return res.request
  }

  const acceptRequest = async (requestId: string) => {
    if (!user?.id) throw new Error("Vui lòng đăng nhập")

    const res = await acceptCoupleRequest(requestId, user.id)

    if (!res.success) {
      throw new Error(res.error || "Chấp nhận lời mời thất bại")
    }

    await refresh()

    return res.couple
  }

  const rejectRequest = async (requestId: string) => {
    if (!user?.id) throw new Error("Vui lòng đăng nhập")

    const res = await rejectCoupleRequest(requestId, user.id)

    if (!res.success) {
      throw new Error(res.error || "Từ chối lời mời thất bại")
    }

    setCouple(null)
    await refresh()
  }

  const cancelRequest = async (requestId: string) => {
    if (!user?.id) throw new Error("Vui lòng đăng nhập")

    const res = await cancelCoupleRequest(requestId, user.id)

    if (!res.success) {
      throw new Error(res.error || "Hủy lời mời thất bại")
    }

    await refresh()
  }

  const unpair = async () => {
    if (!user?.id || !couple?.id) throw new Error("Không có cặp đôi để hủy")

    const res = await unpairCouple(couple.id, user.id)

    if (!res.success) {
      throw new Error(res.error || "Hủy ghép đôi thất bại")
    }

    await refresh()
  }

  const updateAnniversary = async (newDate: string) => {
    if (!user?.id || !couple?.id) throw new Error("Không có cặp đôi hợp lệ")

    const res = await updateAnniversaryDate(couple.id, user.id, newDate)

    if (!res.success) {
      throw new Error(res.error || "Cập nhật ngày kỷ niệm thất bại")
    }

    setCouple((prev) => (prev ? { ...prev, anniversary_date: newDate } : null))
  }

  return {
    user,

    couple: owner && owner === user?.id ? couple : null,

    isLoading,

    error,

    incomingRequests: owner && owner === user?.id ? incomingRequests : [],
    outgoingRequests: owner && owner === user?.id ? outgoingRequests : [],

    refresh,

    sendRequest,

    acceptRequest,

    rejectRequest,

    cancelRequest,

    unpair,

    updateAnniversary,
  }
}
