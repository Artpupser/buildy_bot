export interface Provider<TTarget, TSnapshot> {
  read(target: TTarget): Promise<TSnapshot>;
}
