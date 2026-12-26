import { expect, it } from 'vitest';
import { GRAPHICS } from '../../src/config/graphics';
import { qualityFor } from '../../src/render/suggestQuality';

/** What Chrome says on Windows about a card of this maker. */
const windows = (maker: string, name: string): string => `ANGLE (${maker}, ${name} (0x00002783) Direct3D11 vs_5_0 ps_5_0, D3D11)`;
const nvidia = (name: string) => windows('NVIDIA', `NVIDIA GeForce ${name}`);
const amd = (name: string) => windows('AMD', `AMD Radeon${name}`);
const intel = (name: string) => windows('Intel', `Intel(R) ${name}`);
const apple = (name: string) => `ANGLE (Apple, ANGLE Metal Renderer: Apple ${name}, Unspecified Version)`;

it('picks a picture quality that suits the graphics card', () => {
  const cards: Record<string, string[]> = {
    high: [
      ...['RTX 4070 SUPER', 'RTX 3060 Ti', 'RTX 5060', 'RTX 4080 Laptop GPU', 'RTX 5070 Ti Laptop GPU'].map(nvidia), 'NVIDIA GeForce RTX 3090/PCIe/SSE2',
      ...[' RX 6700 XT', ' RX 7800 XT', ' RX 9070 XT'].map(amd), intel('Arc(TM) B580 Graphics'), ...['M4 Max', 'M2 Ultra'].map(apple),
    ],
    medium: [
      ...['RTX 3060', 'RTX 4060 Laptop GPU', 'RTX 4070 Laptop GPU', 'RTX 2060', 'RTX 3050 Ti Laptop GPU', 'GTX 1060 6GB', 'GTX 1660 SUPER', 'GTX 980 Ti', 'GTX 970'].map(nvidia),
      ...[' RX 7600', ' RX 5600 XT', ' RX 580 Series', ' RX Vega 64', '(TM) 8060S Graphics', ' Pro 5500M'].map(amd), intel('Arc(TM) A770 Graphics'), ...['M2', 'M3 Pro'].map(apple),
      ...['NVIDIA RTX A2000 Laptop GPU', 'NVIDIA Quadro RTX 3000', 'NVIDIA Quadro P4000', 'NVIDIA Quadro M6000'].map((name) => windows('NVIDIA', name)),
      'GeForce GTX 980, or similar', 'Radeon R9 200 Series, or similar', // Firefox says one of these for every newer card
      'Apple GPU', 'WebKit WebGL', '',
    ],
    low: [
      ...['Iris(R) Xe Graphics', 'UHD Graphics 770', 'Arc(TM) 140V GPU (16GB)'].map(intel), 'ANGLE (Intel, Mesa Intel(R) UHD Graphics 620 (KBL GT2), OpenGL 4.6)',
      ...['(TM) Graphics', '(TM) Vega 8 Graphics', '(TM) RX Vega 10 Graphics', ' 780M Graphics', ' RX 6400'].map(amd), ...['MX450', 'GTX 1650', 'GT 1030'].map(nvidia),
      // older laptops, and the small cards in them
      ...['(TM) R2 Graphics', '(TM) R4 Graphics', '(TM) R5 Graphics', '(TM) R7 Graphics', ' HD 7640G'].map(amd),
      ...[' R5 M330', ' (TM) R7 M340', ' R9 M375', ' 530 Series', '(TM) 540X', ' RX 540', ' HD 8670M', ' Pro 560X', ' Pro WX 3200 Series'].map(amd),
      ...['820M', '840M', '920MX', '940MX', 'GTX 850M', 'GTX 860M', 'GTX 965M', 'GTX 970M'].map(nvidia), 'GeForce GTX 480, or similar',
      ...['Quadro K620M', 'Quadro K2100M', 'Quadro M1200', 'Quadro M2000M', 'Quadro P500', 'Quadro P1000', 'Quadro T1000', 'T500', 'T550 Laptop GPU', 'NVS 5200M']
        .map((name) => windows('NVIDIA', `NVIDIA ${name}`)),
      windows('Qualcomm', 'Snapdragon(R) X Elite - X1E78100 - Qualcomm(R) Adreno(TM) GPU'), 'Google SwiftShader',
    ],
  };
  for (const [quality, names] of Object.entries(cards)) for (const name of names) expect(qualityFor(name), name).toBe(quality);
});

it('every setting says in brackets what it is for', () => {
  for (const { label } of Object.values(GRAPHICS)) expect(label).toMatch(/^(Low|Medium|High) \([a-zA-Z ]+\)$/);
});

it('a card with time to spare never gets less than the setting promises', () => {
  for (const { name, renderScale, msaa, spare } of Object.values(GRAPHICS)) {
    expect(spare.renderScale, name).toBeGreaterThanOrEqual(renderScale);
    expect(spare.msaa, name).toBeGreaterThanOrEqual(msaa);
  }
});
