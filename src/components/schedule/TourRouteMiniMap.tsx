"use client"

import { useEffect, useRef } from "react"
import L from "leaflet"
import type {
  TourOrigin,
  LoverInfo,
  TourStop,
} from "@/types/tourPlanner"

export interface TourRouteMiniMapProps {
  origin: TourOrigin
  lover: LoverInfo
  stops: TourStop[]
  polyline: Array<[number, number]>
}

export default function TourRouteMiniMap({
  origin,
  lover,
  stops,
  polyline,
}: TourRouteMiniMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    if ((container as unknown as { _leaflet_id?: number })._leaflet_id) {
      delete (container as unknown as { _leaflet_id?: number })._leaflet_id
    }

    const mapInstance = L.map(container, {
      center: [origin.coordinate.lat, origin.coordinate.lng],
      zoom: 13,
      zoomControl: true,
      scrollWheelZoom: false,
    })

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(mapInstance)

    mapRef.current = mapInstance

    // 1. Vẽ Polyline tuyến đường
    if (polyline.length > 0) {
      const line = L.polyline(polyline, {
        color: "#FF5376",
        weight: 5,
        opacity: 0.85,
        lineCap: "round",
        lineJoin: "round",
      }).addTo(mapInstance)

      try {
        mapInstance.fitBounds(line.getBounds(), { padding: [35, 35] })
      } catch {}
    }

    // 2. Marker điểm xuất phát (Nhà bạn)
    const homeHtml = `
      <div style="position: relative; display: flex; align-items: center; justify-content: center; width: 34px; height: 34px;">
        <div style="width: 28px; height: 28px; border-radius: 9999px; background-color: #3B82F6; border: 2px solid #000; box-shadow: 2px 2px 0px #000; display: flex; align-items: center; justify-content: center; color: #fff; font-size: 13px;">
          🏠
        </div>
      </div>
    `
    const homeIcon = L.divIcon({
      html: homeHtml,
      className: "!bg-transparent !border-0",
      iconSize: [34, 34],
      iconAnchor: [17, 17],
    })
    L.marker([origin.coordinate.lat, origin.coordinate.lng], {
      icon: homeIcon,
    })
      .bindPopup(`<b>Điểm xuất phát</b><br/>${origin.addressName || "Nhà bạn"}`)
      .addTo(mapInstance)

    // 3. Marker đón người thương (nếu có)
    if (lover.isWithLover) {
      const loverHtml = `
        <div style="position: relative; display: flex; align-items: center; justify-content: center; width: 34px; height: 34px;">
          <div style="width: 28px; height: 28px; border-radius: 9999px; background-color: #EC4899; border: 2px solid #000; box-shadow: 2px 2px 0px #000; display: flex; align-items: center; justify-content: center; color: #fff; font-size: 13px;">
            ❤️
          </div>
        </div>
      `
      const loverIcon = L.divIcon({
        html: loverHtml,
        className: "!bg-transparent !border-0",
        iconSize: [34, 34],
        iconAnchor: [17, 17],
      })
      L.marker([lover.pickupCoordinate.lat, lover.pickupCoordinate.lng], {
        icon: loverIcon,
      })
        .bindPopup(
          `<b>Đón & Trả người thương</b><br/>${lover.partnerName || "Người thương"}<br/>${lover.pickupAddress}`,
        )
        .addTo(mapInstance)
    }

    // 4. Marker các quán ăn theo số thứ tự (1, 2, 3...)
    stops.forEach((stop, idx) => {
      const stopHtml = `
        <div style="position: relative; display: flex; align-items: center; justify-content: center; width: 34px; height: 34px;">
          <div style="width: 28px; height: 28px; border-radius: 8px; background-color: #F59E0B; border: 2px solid #000; box-shadow: 2px 2px 0px #000; display: flex; align-items: center; justify-content: center; color: #000; font-weight: 900; font-size: 13px;">
            ${idx + 1}
          </div>
        </div>
      `
      const stopIcon = L.divIcon({
        html: stopHtml,
        className: "!bg-transparent !border-0",
        iconSize: [34, 34],
        iconAnchor: [17, 17],
      })
      L.marker([stop.coordinate.lat, stop.coordinate.lng], {
        icon: stopIcon,
      })
        .bindPopup(
          `<b>Trạm ${idx + 1}: ${stop.placeName}</b><br/>${stop.address}<br/>${
            stop.selectedDishes.length > 0
              ? `<i>Món chọn: ${stop.selectedDishes.join(", ")}</i>`
              : ""
          }`,
        )
        .addTo(mapInstance)
    })

    const t = setTimeout(() => mapInstance.invalidateSize(), 250)

    return () => {
      clearTimeout(t)
      mapInstance.remove()
      mapRef.current = null
    }
  }, [origin, lover, stops, polyline])

  return (
    <div className="relative w-full h-[320px] rounded-xl overflow-hidden border-2 border-black shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] bg-slate-100">
      <div ref={containerRef} className="w-full h-full" />
    </div>
  )
}
