import { useEffect, useMemo, useState } from 'react';
import { buildUnderbaseLayer } from '../lib/svgProcessor';
import type { ColorLayer, UnderbaseConfig } from '../types';

interface UnderbaseBuildResult {
  sourceLayers: ColorLayer[];
  sourceConfig: UnderbaseConfig;
  underbase: ColorLayer | null;
  error: string | null;
}

export function useUnderbaseLayers(layers: ColorLayer[], config: UnderbaseConfig) {
  const [result, setResult] = useState<UnderbaseBuildResult | null>(null);
  const visibleLayers = useMemo(() => layers.filter((layer) => layer.visible), [layers]);

  useEffect(() => {
    if (!config.enabled) return;

    let isCurrent = true;
    buildUnderbaseLayer(layers, config).then(
      (underbase) => {
        if (!isCurrent) return;
        setResult({
          sourceLayers: layers,
          sourceConfig: config,
          underbase,
          error: null,
        });
      },
      (error: unknown) => {
        if (!isCurrent) return;
        setResult({
          sourceLayers: layers,
          sourceConfig: config,
          underbase: null,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    );

    return () => {
      isCurrent = false;
    };
  }, [config, layers]);

  const currentResult =
    result?.sourceLayers === layers && result.sourceConfig === config ? result : null;
  const loading = config.enabled && !currentResult;
  const error = config.enabled ? currentResult?.error ?? null : null;
  const underbase =
    config.enabled && currentResult && !currentResult.error ? currentResult.underbase : null;

  const finalLayers = useMemo(() => {
    if (!underbase) return visibleLayers;
    return config.placement === 'first'
      ? [underbase, ...visibleLayers]
      : [...visibleLayers, underbase];
  }, [config.placement, underbase, visibleLayers]);

  return {
    finalLayers,
    isReady: !loading && !error,
    loading,
    error,
  };
}
