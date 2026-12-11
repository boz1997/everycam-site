// HEIC çözücü, ayrı iş parçacığında: 12 MP bir kareyi açmak telefonda birkaç saniye
// sürüyor, sayfa o sırada donmasın. libheif (LGPL-3.0), npm: libheif-js.
import libheif from 'libheif-js/libheif-wasm/libheif-bundle.mjs';

const scope = self as unknown as {
  onmessage: (e: MessageEvent<ArrayBuffer>) => void;
  postMessage(message: unknown, transfer?: Transferable[]): void;
};

scope.onmessage = async (e) => {
  try {
    const lib = libheif();
    await lib.ready;
    const image = new lib.HeifDecoder().decode(new Uint8Array(e.data))[0];
    if (!image) throw new Error('no image');
    const width = image.get_width();
    const height = image.get_height();
    const target = { data: new Uint8ClampedArray(width * height * 4), width, height };
    await new Promise<void>((res, rej) => image.display(target, (out) => (out ? res() : rej(new Error('decode')))));
    scope.postMessage({ width, height, data: target.data.buffer }, [target.data.buffer]);
  } catch (err) {
    scope.postMessage({ error: String((err as Error)?.message ?? err) });
  }
};
