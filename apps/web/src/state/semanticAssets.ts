import profiles from '@wordsolv/semantic-core/dict/assets/profiles.json?url&no-inline'
import probes from '@wordsolv/semantic-core/dict/assets/ru.probes.json?url&no-inline'
import suggestable from '@wordsolv/semantic-core/dict/assets/ru.suggestable.bin?url&no-inline'
import vectors from '@wordsolv/semantic-core/dict/assets/ru.vec.bin?url&no-inline'
import type { SemanticAssetUrls } from '../worker/semanticProtocol'

/** Size of ru.vec.bin, to show how much is still to come. */
export const VECTORS_BYTES = 27_540_158

/** The Contexto data. The build puts a hash of the content into the names, so a new release never mixes old and new files. */
export const semanticAssetUrls = (): SemanticAssetUrls => ({ vectors, probes, profiles, suggestable })
