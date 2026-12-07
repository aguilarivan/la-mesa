const retryableCaptureErrors = new Set(['NotReadableError','AbortError','OverconstrainedError']);

export async function openMicrophone(deviceId,signal) {
  const device = deviceId ? {deviceId:{exact:deviceId}} : {};
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio:{...device,echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false
    });
  } catch (error) {
    if (signal?.aborted || !retryableCaptureErrors.has(error.name)) throw error;
    // Algunos dispositivos solo abren con sus parámetros de audio por defecto.
    return navigator.mediaDevices.getUserMedia({audio:deviceId ? device : true,video:false});
  }
}

export function voiceError(error) {
  if (['NotAllowedError','SecurityError'].includes(error.name)) {
    return 'El navegador no dio permiso para usar el micrófono. Habilitalo para esta página y tocá «Reconectar».';
  }
  if (error.name === 'NotFoundError') {
    return 'El navegador no encontró un micrófono. Conectá uno o elegí otra entrada y tocá «Reconectar».';
  }
  if (retryableCaptureErrors.has(error.name)) {
    return 'El navegador detectó el micrófono pero no pudo abrirlo. Elegí otra entrada, o probá en Chrome si estás dentro de la vista previa.';
  }
  return error.message || 'No pude abrir la llamada.';
}
