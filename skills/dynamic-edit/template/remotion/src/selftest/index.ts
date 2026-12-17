import {registerRoot} from 'remotion';
import {SelftestRoot} from './SelftestRoot';

// Standalone entry: ./selftest.sh renders from here so the check does not need a plan or track.
registerRoot(SelftestRoot);
