import React, { useEffect, useState } from 'react';
import { Cloud, Cpu, CheckCircle2, XCircle, RefreshCw } from 'lucide-react';
import { TTSProviderType } from '../../lib/interface/index.js';
import {
  useTTSConfigQuery,
  useTTSStatusQuery,
  useUpdateTTSConfigMutation,
} from '../../lib/hook/queries/index.js';

interface TtsProviderSwitcherProps {
  compact?: boolean;
}

export const TtsProviderSwitcher: React.FC<TtsProviderSwitcherProps> = ({ compact = false }) => {
  const { data: config } = useTTSConfigQuery();
  const { data: ttsStatus } = useTTSStatusQuery();
  const updateConfig = useUpdateTTSConfigMutation();

  const activeProvider: TTSProviderType = config?.provider === 'colab' ? 'colab' : 'local';
  const [selectedProvider, setSelectedProvider] = useState<TTSProviderType>(activeProvider);
  const [colabUrlInput, setColabUrlInput] = useState<string>(config?.colabUrl || '');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (config) {
      setSelectedProvider(config.provider === 'colab' ? 'colab' : 'local');
      setColabUrlInput((prev) => (prev ? prev : config.colabUrl || ''));
    }
  }, [config]);

  const handleSelectProvider = async (next: TTSProviderType) => {
    setSelectedProvider(next);
    setFeedback(null);

    if (next === 'local') {
      try {
        const res = await updateConfig.mutateAsync({ provider: 'local' });
        setFeedback({
          type: 'ok',
          text: res.status.online ? 'Đang dùng Local TTS (Online)' : 'Đã chuyển sang Local TTS (đang tắt)',
        });
      } catch (err: any) {
        setFeedback({
          type: 'err',
          text: err.response?.data?.error || 'Không thể chuyển sang Local TTS',
        });
      }
    }
  };

  const handleSaveColab = async () => {
    const trimmed = colabUrlInput.trim();
    if (!trimmed) {
      setFeedback({ type: 'err', text: 'Vui lòng dán Cloudflare Tunnel URL từ Colab.' });
      return;
    }
    setFeedback(null);
    try {
      const res = await updateConfig.mutateAsync({
        provider: 'colab',
        colabUrl: trimmed,
      });
      setColabUrlInput(res.config.colabUrl || trimmed);
      setFeedback({
        type: res.status.online ? 'ok' : 'err',
        text: res.status.online
          ? 'Kết nối Google Colab TTS thành công!'
          : 'Đã lưu URL nhưng chưa kết nối được Colab (kiểm tra notebook đang chạy chưa).',
      });
    } catch (err: any) {
      setFeedback({
        type: 'err',
        text: err.response?.data?.error || 'URL không hợp lệ hoặc lỗi kết nối',
      });
    }
  };

  const isColabActive = activeProvider === 'colab';
  const isOnline = Boolean(ttsStatus?.online);

  return (
    <div
      className={`rounded-xl border border-studio-800 bg-studio-950/70 ${
        compact ? 'p-3 space-y-2.5' : 'p-4 space-y-3'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-300">Nguồn chạy TTS:</span>
          <div className="inline-flex p-0.5 rounded-lg bg-studio-900 border border-studio-800">
            <button
              type="button"
              onClick={() => handleSelectProvider('local')}
              disabled={updateConfig.isPending}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                selectedProvider === 'local'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Cpu className="w-3.5 h-3.5" />
              <span>Local</span>
            </button>
            <button
              type="button"
              onClick={() => handleSelectProvider('colab')}
              disabled={updateConfig.isPending}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                selectedProvider === 'colab'
                  ? 'bg-amber-500 text-black'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Cloud className="w-3.5 h-3.5" />
              <span>Colab</span>
            </button>
          </div>
        </div>

        <div
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
            isOnline
              ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-400'
              : 'bg-rose-950/40 border-rose-500/30 text-rose-400'
          }`}
        >
          {isOnline ? (
            <CheckCircle2 className="w-3 h-3" />
          ) : (
            <XCircle className="w-3 h-3" />
          )}
          <span>
            {isColabActive ? 'Colab' : 'Local'}: {isOnline ? 'Online' : 'Offline'}
          </span>
        </div>
      </div>

      {selectedProvider === 'colab' && (
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="url"
            value={colabUrlInput}
            onChange={(e) => setColabUrlInput(e.target.value)}
            placeholder="https://xxxx.trycloudflare.com"
            className="flex-1 bg-studio-900 border border-studio-700 rounded-lg px-3 py-1.5 text-xs text-white placeholder-slate-500 font-mono focus:outline-none focus:border-amber-500"
          />
          <button
            type="button"
            onClick={handleSaveColab}
            disabled={updateConfig.isPending}
            className="flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black text-xs font-semibold transition-colors disabled:opacity-50 shrink-0"
          >
            {updateConfig.isPending && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
            <span>Lưu & Kiểm tra</span>
          </button>
        </div>
      )}

      {feedback && (
        <p
          className={`text-[11px] ${
            feedback.type === 'ok' ? 'text-emerald-400' : 'text-rose-400'
          }`}
        >
          {feedback.text}
        </p>
      )}
    </div>
  );
};
