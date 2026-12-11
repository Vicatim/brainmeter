---
title: TypeScript tips
tags: [tech, typescript]
---

# TypeScript tips

## Narrowing

Use discriminated unions with a `kind` field and a `switch`; the compiler checks that every case is handled when you add `const _never: never = x` in the default branch.

## Utility types

| Type | Use |
|---|---|
| `Partial<T>` | all fields optional |
| `Pick<T, K>` | only some fields |
| `Record<K, V>` | object map |
| `ReturnType<F>` | type of a function result |

## Config

Turn on `strict` and `noUncheckedIndexedAccess`. The second one makes `arr[i]` possibly `undefined`, which catches many bugs.
