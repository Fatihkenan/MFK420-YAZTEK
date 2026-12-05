import { useCallback, useEffect, useRef, useState } from 'react';

const idleWave = () => Array(26).fill(6);

const chooseMimeType = () => [
    'audio/webm;codecs=opus',
    'audio/ogg;codecs=opus',
    'audio/mp4',
].find((type) => window.MediaRecorder?.isTypeSupported?.(type)) ?? '';

export default function useAudioRecorder(onRecordingReady, _language = 'tr-TR', maxDurationMs = 180_000) {
    const [isRecording, setIsRecording] = useState(false);
    const [waveHeights, setWaveHeights] = useState(idleWave);
    const [recorderError, setRecorderError] = useState('');
    const recorderRef = useRef(null);
    const streamRef = useRef(null);
    const audioContextRef = useRef(null);
    const animationRef = useRef(null);
    const timeoutRef = useRef(null);
    const callbackRef = useRef(onRecordingReady);
    callbackRef.current = onRecordingReady;

    const cleanup = useCallback(() => {
        if (animationRef.current) window.cancelAnimationFrame(animationRef.current);
        window.clearTimeout(timeoutRef.current);
        animationRef.current = null;
        timeoutRef.current = null;
        streamRef.current?.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
            audioContextRef.current.close();
        }
        audioContextRef.current = null;
        setWaveHeights(idleWave());
    }, []);

    const stopRecording = useCallback(() => {
        const recorder = recorderRef.current;
        if (recorder?.state === 'recording') recorder.stop();
    }, []);

    const startRecording = useCallback(async () => {
        setRecorderError('');
        if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
            const message = 'Bu tarayıcı MediaRecorder ve mikrofon erişimini desteklemiyor.';
            setRecorderError(message);
            throw new Error(message);
        }

        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
            });
            streamRef.current = stream;

            const AudioContext = window.AudioContext || window.webkitAudioContext;
            if (!AudioContext) throw new Error('Web Audio API desteklenmiyor.');
            const audioContext = new AudioContext();
            audioContextRef.current = audioContext;

            const source = audioContext.createMediaStreamSource(stream);
            const analyser = audioContext.createAnalyser();
            analyser.fftSize = 512;
            analyser.smoothingTimeConstant = 0.72;
            source.connect(analyser);

            const samples = new Uint8Array(analyser.fftSize);
            let lastPaint = 0;

            const drawWave = (timestamp) => {
                analyser.getByteTimeDomainData(samples);
                if (timestamp - lastPaint >= 70) {
                    const step = Math.max(1, Math.floor(samples.length / 26));
                    const heights = Array.from({ length: 26 }, (_, index) => {
                        const amplitude = Math.abs(samples[index * step] - 128) / 128;
                        return 6 + Math.min(32, amplitude * 95);
                    });
                    setWaveHeights(heights);
                    lastPaint = timestamp;
                }
                animationRef.current = window.requestAnimationFrame(drawWave);
            };
            animationRef.current = window.requestAnimationFrame(drawWave);

            const mimeType = chooseMimeType();
            const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
            const chunks = [];
            recorderRef.current = recorder;

            recorder.ondataavailable = (event) => {
                if (event.data?.size) chunks.push(event.data);
            };
            recorder.onerror = () => {
                setRecorderError('Tarayıcı ses kaydını tamamlayamadı.');
                setIsRecording(false);
                cleanup();
            };
            recorder.onstop = () => {
                const blob = new Blob(chunks, { type: recorder.mimeType || mimeType || 'audio/webm' });
                recorderRef.current = null;
                setIsRecording(false);
                cleanup();
                callbackRef.current(blob);
            };

            recorder.start(250);
            setIsRecording(true);
            timeoutRef.current = window.setTimeout(stopRecording, maxDurationMs);
        } catch (error) {
            cleanup();
            const permissionDenied = error?.name === 'NotAllowedError' || error?.name === 'SecurityError';
            const message = permissionDenied
                ? 'Mikrofon izni verilmedi. Tarayıcı ayarlarından erişimi aç.'
                : error?.message || 'Mikrofon başlatılamadı.';
            setRecorderError(message);
            throw new Error(message);
        }
    }, [cleanup, maxDurationMs, stopRecording]);

    useEffect(() => () => {
        const recorder = recorderRef.current;
        recorderRef.current = null;
        if (recorder) {
            recorder.onstop = null;
            if (recorder.state === 'recording') recorder.stop();
        }
        cleanup();
    }, [cleanup]);

    return {
        isRecording,
        waveHeights,
        recorderError,
        startRecording,
        stopRecording,
    };
}