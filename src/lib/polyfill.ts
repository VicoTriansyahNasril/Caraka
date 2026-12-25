/** Dipakai pdf.js, tetapi baru ada di Chrome 114-119 dan Safari 17.4. Harus diimpor paling awal di halaman dan tiap worker. */
Promise.withResolvers ??= function <T>(this: PromiseConstructor) {
  let resolve!: PromiseWithResolvers<T>['resolve']
  let reject!: PromiseWithResolvers<T>['reject']
  const promise = new this<T>((a, b) => ([resolve, reject] = [a, b]))
  return { promise, resolve, reject }
}

function transfer(this: ArrayBuffer, length = this.byteLength) {
  const copy = new ArrayBuffer(length)
  new Uint8Array(copy).set(new Uint8Array(this, 0, Math.min(length, this.byteLength)))
  // Buffer lama dilepas, sama seperti perilaku aslinya.
  structuredClone(this, { transfer: [this] })
  return copy
}
ArrayBuffer.prototype.transfer ??= transfer
ArrayBuffer.prototype.transferToFixedLength ??= transfer
export {}
