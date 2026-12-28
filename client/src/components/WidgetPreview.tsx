import React from 'react';
import { Send, Sparkles } from 'lucide-react';
import type { WidgetConfig } from '../types';

interface WidgetPreviewProps {
  widget: WidgetConfig;
  welcomeMessage: string;
  opdName?: string;
}

export const WidgetPreview: React.FC<WidgetPreviewProps> = ({
  widget,
  welcomeMessage,
  opdName,
}) => {
  const color = widget.primaryColor || '#0D62BA';
  const sampleQuestion =
    widget.quickPrompts && widget.quickPrompts.length > 0
      ? widget.quickPrompts[0]
      : `Bagaimana layanan di ${opdName || 'instansi ini'}?`;

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_12px_rgba(10,60,117,0.04)] overflow-hidden">
      <div className="sleman-card-header px-5 py-3.5 border-b border-slate-200/90 flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-slate-800">
          Pratinjau Langsung Widget
        </span>
        <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-white border border-[#CBD8EA] text-[#0A3C75]">
          {widget.position === 'bottom-left' ? 'Kiri Bawah' : 'Kanan Bawah'}
        </span>
      </div>

      <div className="p-5 bg-[#F4F6FA] flex flex-col items-center">
        {/* Chat Window Mockup */}
        <div className="w-full max-w-[350px] bg-white rounded-2xl border border-slate-200 shadow-lg overflow-hidden">
          <div
            className="px-4 py-3.5 text-white flex items-center gap-3"
            style={{ backgroundColor: color }}
          >
            <div className="w-9 h-9 rounded-xl bg-white/20 border border-white/25 flex items-center justify-center font-bold text-xs shrink-0">
              {widget.avatarText || 'SD'}
            </div>
            <div className="min-w-0">
              <div className="font-bold text-sm truncate">
                {widget.headerTitle || 'SIDA Chatbot'}
              </div>
              <div className="text-[11px] text-white/85 truncate">
                {widget.headerSubtitle || opdName || 'Asisten Virtual Resmi'}
              </div>
            </div>
          </div>

          <div className="p-4 bg-slate-50 space-y-3 min-h-[235px]">
            <div className="bg-white border border-slate-200 rounded-2xl rounded-bl-sm px-3.5 py-2.5 text-xs text-slate-700 leading-relaxed shadow-2xs">
              {welcomeMessage || 'Halo! Ada yang bisa saya bantu hari ini?'}
            </div>

            {widget.quickPrompts && widget.quickPrompts.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {widget.quickPrompts.slice(0, 3).map((prompt, idx) => (
                  <span
                    key={idx}
                    className="text-[11px] px-2.5 py-1 rounded-full bg-white border border-slate-200 text-slate-700"
                  >
                    {prompt}
                  </span>
                ))}
              </div>
            )}

            <div className="flex justify-end">
              <div
                className="text-white rounded-2xl rounded-br-sm px-3.5 py-2 text-xs max-w-[82%]"
                style={{ backgroundColor: color }}
              >
                {sampleQuestion}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl rounded-bl-sm px-3.5 py-2.5 text-xs text-slate-700 space-y-1.5">
              <div>
                Berikut informasi resmi dari{' '}
                <strong>{opdName || widget.headerTitle}</strong> sesuai dokumen &amp;
                sumber yang telah terindeks di SIDA.
              </div>
              <div className="pt-1.5 border-t border-dashed border-slate-200 flex items-center gap-1 text-[10px] text-slate-500">
                <Sparkles className="w-3 h-3 text-[#0A3C75]" />
                Sumber: Basis Pengetahuan {widget.headerTitle || 'SIDA'}
              </div>
            </div>
          </div>

          <div className="p-3 bg-white border-t border-slate-100">
            <div className="flex items-center gap-2">
              <div className="flex-1 text-xs text-slate-400 border border-slate-200 rounded-lg px-3 py-2 bg-slate-50/50">
                Ketik pertanyaan Anda...
              </div>
              <div
                className="w-8 h-8 rounded-lg text-white flex items-center justify-center shrink-0"
                style={{ backgroundColor: color }}
              >
                <Send className="w-3.5 h-3.5" />
              </div>
            </div>
            <div className="text-center text-[10px] text-slate-400 mt-2">
              Didukung oleh <strong className="text-slate-500">SIDA</strong> • Diskominfo Kab. Sleman
            </div>
          </div>
        </div>

        {/* Floating Launcher Pill Preview */}
        <div
          className={`w-full max-w-[350px] mt-4 flex ${
            widget.position === 'bottom-left' ? 'justify-start' : 'justify-end'
          }`}
        >
          <div
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-white text-xs font-semibold shadow-md"
            style={{ backgroundColor: color }}
          >
            <span className="w-2 h-2 rounded-full bg-white/80" />
            <span>{widget.launcherLabel || 'Tanya SIDA'}</span>
          </div>
        </div>
      </div>
    </div>
  );
};
