export const FORMAT_FLASH_MS = 1200;

export class FormatFlash {
  active = $state(false);
  #timer: ReturnType<typeof setTimeout> | undefined;

  show = () => {
    this.active = true;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => { this.active = false; }, FORMAT_FLASH_MS);
  };

  dispose = () => {
    clearTimeout(this.#timer);
  };
}
