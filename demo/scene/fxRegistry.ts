import type React from 'react';
import {CafoCard} from './CafoCard';
import {GasPlumes} from './GasPlumes';
import {GasTiles} from './GasTiles';
import {HookBarn} from './HookBarn';
import {WasteRoute} from './WasteRoute';
import type {FxProps} from './types';

export const DEMO_FX: Record<string, React.FC<FxProps>> = {
  hookBarn: HookBarn,
  cafoCard: CafoCard,
  wasteRoute: WasteRoute,
  gasPlumes: GasPlumes,
  gasTiles: GasTiles,
};
