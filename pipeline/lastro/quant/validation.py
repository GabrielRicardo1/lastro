"""Cross-validation for financial time series.

Shuffled k-fold mixes past and future: neighboring days have nearly identical
features and the model "remembers" the answer. The alternative is to split
time into contiguous blocks and, in training,
- purge events whose label [t0, t1] overlaps the test block;
- apply an embargo: also drop the ones that start right after the test block.
In walk_forward mode training only uses the past (what one would do for real).
"""

import numpy as np


def purged_folds(t0, t1, n_folds=5, embargo=0.01, walk_forward=False):
    t0 = np.asarray(t0)
    t1 = np.asarray(t1)
    dates = np.unique(t0)
    blocks = np.array_split(dates, n_folds)
    n_emb = int(len(dates) * embargo)
    for block in blocks:
        first, last = block[0], block[-1]
        test = (t0 >= first) & (t0 <= last)
        labels_end = t1[test].max()
        pos = min(len(dates) - 1, np.searchsorted(dates, labels_end, side='right') - 1 + n_emb)
        before = t1 < first
        after = t0 > max(dates[pos], labels_end)
        train = before if walk_forward else (before | after)
        if not train.any():
            continue
        yield np.nonzero(train)[0], np.nonzero(test)[0]


def shuffled_folds(n, n_folds=5, seed=0):
    """Plain k-fold with shuffling (what the original notebook does)."""
    idx = np.random.default_rng(seed).permutation(n)
    for test in np.array_split(idx, n_folds):
        train = np.setdiff1d(idx, test, assume_unique=True)
        yield train, np.sort(test)
