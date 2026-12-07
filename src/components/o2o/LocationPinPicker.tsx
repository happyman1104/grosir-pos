"use client";

import { useState } from "react";
import {
  Crosshair,
  ExternalLink,
  Loader2,
  MapPin,
  Trash2,
} from "lucide-react";
import {
  buildGoogleMapsUrl,
  buildOsmEmbedUrl,
  isValidGeoPoint,
  parseCoordinateValue,
} from "@/features/o2o/geo";

interface LocationPinPickerProps {
  latitude: string;
  longitude: string;
  onChange: (coords: { latitude: string; longitude: string }) => void;
  label?: string;
  helperText?: string;
  compact?: boolean;
}

export function LocationPinPicker({
  latitude,
  longitude,
  onChange,
  label = "Titik Koordinat Lokasi (GPS)",
  helperText,
  compact = false,
}: LocationPinPickerProps) {
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [showMap, setShowMap] = useState(!compact);

  const parsedLat = parseCoordinateValue(latitude);
  const parsedLng = parseCoordinateValue(longitude);
  const hasValidPoint = isValidGeoPoint(parsedLat, parsedLng);

  const handleUseMyLocation = () => {
    setGeoError(null);
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGeoError(
        "Browser ini tidak mendukung deteksi GPS. Silakan isi koordinat secara manual.",
      );
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const nextLat = position.coords.latitude.toFixed(6);
        const nextLng = position.coords.longitude.toFixed(6);
        onChange({ latitude: nextLat, longitude: nextLng });
        setShowMap(true);
        setLocating(false);
      },
      (err) => {
        setLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGeoError(
            "Izin akses lokasi ditolak browser. Aktifkan izin lokasi atau isi koordinat secara manual.",
          );
        } else if (err.code === err.TIMEOUT) {
          setGeoError(
            "Waktu pencarian GPS habis. Coba lagi di area terbuka atau isi koordinat secara manual.",
          );
        } else {
          setGeoError(
            "Lokasi GPS tidak tersedia saat ini. Anda tetap dapat mengisi koordinat secara manual.",
          );
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 30000,
      },
    );
  };

  const handleClear = () => {
    setGeoError(null);
    onChange({ latitude: "", longitude: "" });
  };

  return (
    <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-800">
          <MapPin className="h-3.5 w-3.5 text-[#0b3b2e]" />
          <span>{label}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleUseMyLocation}
            disabled={locating}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0b3b2e] px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#092f25] disabled:opacity-60"
          >
            {locating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Crosshair className="h-3.5 w-3.5" />
            )}
            <span>{locating ? "Mendeteksi GPS..." : "Gunakan Lokasi GPS Saya"}</span>
          </button>
          {(latitude || longitude) && (
            <button
              type="button"
              onClick={handleClear}
              title="Hapus titik koordinat"
              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs font-medium text-stone-600 transition hover:border-red-300 hover:text-red-700"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Hapus</span>
            </button>
          )}
        </div>
      </div>

      {helperText && (
        <p className="text-[11px] leading-relaxed text-stone-600">{helperText}</p>
      )}

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="mb-1 block text-[11px] font-medium text-stone-600">
            Latitude (-90 s.d. 90)
          </label>
          <input
            type="text"
            inputMode="decimal"
            value={latitude}
            onChange={(e) =>
              onChange({ latitude: e.target.value, longitude })
            }
            placeholder="-6.208763"
            className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 font-mono text-xs text-stone-900 focus:border-[#0b3b2e] focus:outline-none focus:ring-1 focus:ring-[#0b3b2e]"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-stone-600">
            Longitude (-180 s.d. 180)
          </label>
          <input
            type="text"
            inputMode="decimal"
            value={longitude}
            onChange={(e) =>
              onChange({ latitude, longitude: e.target.value })
            }
            placeholder="106.845599"
            className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 font-mono text-xs text-stone-900 focus:border-[#0b3b2e] focus:outline-none focus:ring-1 focus:ring-[#0b3b2e]"
          />
        </div>
      </div>

      {geoError && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">
          {geoError}
        </p>
      )}

      {hasValidPoint && parsedLat !== null && parsedLng !== null && (
        <div className="space-y-2 pt-0.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-800">
              <MapPin className="h-3 w-3" />
              Pin aktif: {parsedLat.toFixed(5)}, {parsedLng.toFixed(5)}
            </span>
            <div className="flex items-center gap-2">
              {compact && (
                <button
                  type="button"
                  onClick={() => setShowMap((prev) => !prev)}
                  className="font-medium text-[#0b3b2e] underline-offset-2 hover:underline"
                >
                  {showMap ? "Sembunyikan Peta" : "Lihat Pratinjau Peta"}
                </button>
              )}
              <a
                href={buildGoogleMapsUrl(parsedLat, parsedLng)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-[#0b3b2e] underline-offset-2 hover:underline"
              >
                <span>Google Maps</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>

          {showMap && (
            <div className="overflow-hidden rounded-lg border border-stone-200 bg-white">
              <iframe
                title="Pratinjau Peta Lokasi"
                src={buildOsmEmbedUrl(parsedLat, parsedLng)}
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                className={compact ? "h-32 w-full border-0" : "h-40 w-full border-0"}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
