import {
  Component,
  ElementRef,
  AfterViewInit,
  OnDestroy,
  ViewChild,
  Input,
  Output,
  EventEmitter,
  signal,
  inject,
  PLATFORM_ID,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

@Component({
  selector: 'app-logo-loader',
  standalone: true,
  templateUrl: './precarga.html',
  styleUrl: './precarga.css',
})
export class LogoLoaderComponent implements AfterViewInit, OnDestroy {
  private readonly platformId = inject(PLATFORM_ID);

  @ViewChild('stageRef') stageRef!: ElementRef<HTMLElement>;
  @ViewChild('svgRef') svgRef!: ElementRef<SVGSVGElement>;
  @ViewChild('logoGroupRef') logoGroupRef!: ElementRef<SVGGElement>;
  @ViewChild('outlineGroupRef') outlineGroupRef!: ElementRef<SVGGElement>;
  @ViewChild('filledGroupRef') filledGroupRef!: ElementRef<SVGGElement>;
  @ViewChild('rasterImgRef') rasterImgRef!: ElementRef<SVGImageElement>;

  /** Ruta del logo dentro de public/ */
  @Input() logoSrc = '/logo.png';
  /** Si es true, se repite en bucle; si es false, emite completed() tras el hold */
  @Input() loop = true;
  @Output() completed = new EventEmitter<void>();

  readonly instanceId = `bl-loader-${Math.random().toString(36).slice(2, 9)}`;
  readonly isPaused = signal(false);
  readonly reducedMotion = signal(false);
  readonly imageFailed = signal(false);

  // Tiempos exactos del contrato de animación (en ms)
  private readonly CYCLE_MS = 5600;
  private readonly DRAW_DURATION = 2650;
  private readonly FILL_START = 3100;
  private readonly FILL_DURATION = 700;
  private readonly FADE_OUT_START = 5000;
  private readonly FADE_OUT_DURATION = 600;

  private rafId: number | null = null;
  private lastTimestamp: number | null = null;
  private elapsed = 0;
  private isVisible = true;
  private isPageHidden = false;
  private observer?: IntersectionObserver;
  private motionQuery?: MediaQueryList;
  private strokeItems: Array<{
    el: SVGGeometryElement;
    length: number;
    delay: number;
  }> = [];

  ngAfterViewInit(): void {
    if (!isPlatformBrowser(this.platformId)) return;

    this.setupMotionPreference();
    this.prepareStrokes();
    this.setupObservers();
    this.waitForImageAndStart();
  }

  private ease(v: number): number {
    const clamped = Math.max(0, Math.min(1, v));
    return 0.5 - 0.5 * Math.cos(Math.PI * clamped);
  }

  private setupMotionPreference(): void {
    this.motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.reducedMotion.set(this.motionQuery.matches);
    this.motionQuery.addEventListener('change', this.onMotionChange);
  }

  private readonly onMotionChange = (e: MediaQueryListEvent): void => {
    this.reducedMotion.set(e.matches);
    if (e.matches) {
      this.stopLoop();
      this.applyStaticFilledState();
    } else if (!this.isPaused()) {
      this.lastTimestamp = null;
      this.startLoop();
    }
  };

  private prepareStrokes(): void {
    const svg = this.svgRef?.nativeElement;
    if (!svg) return;

    const elements = Array.from(
      svg.querySelectorAll<SVGElement>('.draw-path')
    );

    this.strokeItems = elements.map((el) => {
      const delay = Number(el.getAttribute('data-delay') || 0);
      // Solo <path>, <line>, <rect>, etc. implementan getTotalLength()
      const hasLength =
        'getTotalLength' in el &&
        typeof (el as SVGGeometryElement).getTotalLength === 'function';

      const length = hasLength
        ? (el as SVGGeometryElement).getTotalLength()
        : 220; // Longitud estimada para elementos <text>

      el.style.strokeDasharray = `${length}`;
      el.style.strokeDashoffset = `${length}`;
      return { el: el as SVGGeometryElement, length, delay };
    });
  }

  private setupObservers(): void {
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    window.addEventListener('pagehide', this.onPageHide);
    window.addEventListener('pageshow', this.onPageShow);

    this.observer = new IntersectionObserver(
      (entries) => {
        this.isVisible = entries.some((entry) => entry.isIntersecting);
        if (this.isVisible && !this.isPaused() && !this.isPageHidden && !this.reducedMotion()) {
          this.lastTimestamp = null;
          this.startLoop();
        } else if (!this.isVisible) {
          this.stopLoop();
        }
      },
      { threshold: 0.05 }
    );
    this.observer.observe(this.stageRef.nativeElement);
  }

  private readonly onVisibilityChange = (): void => {
    this.isPageHidden = document.hidden;
    if (this.isPageHidden) {
      this.stopLoop();
    } else if (!this.isPaused() && this.isVisible && !this.reducedMotion()) {
      this.lastTimestamp = null;
      this.startLoop();
    }
  };

  private readonly onPageHide = (): void => {
    this.stopLoop();
  };

  private readonly onPageShow = (): void => {
    if (!this.isPaused() && this.isVisible && !this.reducedMotion()) {
      this.lastTimestamp = null;
      this.startLoop();
    }
  };

  private waitForImageAndStart(): void {
    const img = new Image();
    img.src = this.logoSrc;
    img.onload = () => {
      if (this.reducedMotion()) {
        this.applyStaticFilledState();
      } else {
        this.startLoop();
      }
    };
    img.onerror = () => {
      this.imageFailed.set(true);
      if (this.reducedMotion()) {
        this.applyStaticOutlineFallback();
      } else {
        this.startLoop();
      }
    };
  }

  private applyStaticFilledState(): void {
    this.logoGroupRef.nativeElement.style.opacity = '1';
    this.outlineGroupRef.nativeElement.style.opacity = '0';
    this.filledGroupRef.nativeElement.style.opacity = '1';
    for (const item of this.strokeItems) {
      item.el.style.strokeDashoffset = '0';
    }
  }

  private applyStaticOutlineFallback(): void {
    this.logoGroupRef.nativeElement.style.opacity = '1';
    this.outlineGroupRef.nativeElement.style.opacity = '1';
    this.filledGroupRef.nativeElement.style.opacity = '0';
    for (const item of this.strokeItems) {
      item.el.style.strokeDashoffset = '0';
    }
  }

  private startLoop(): void {
    if (this.rafId !== null) return;
    this.rafId = requestAnimationFrame(this.tick);
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.lastTimestamp = null;
  }

  private readonly tick = (timestamp: number): void => {
    if (this.lastTimestamp === null) {
      this.lastTimestamp = timestamp;
    }
    const delta = timestamp - this.lastTimestamp;
    this.lastTimestamp = timestamp;

    if (!this.isPaused() && !this.isPageHidden && this.isVisible) {
      this.elapsed += delta;

      if (this.elapsed >= this.CYCLE_MS) {
        if (!this.loop) {
          this.renderFrame(this.FADE_OUT_START + this.FADE_OUT_DURATION);
          this.stopLoop();
          this.completed.emit();
          return;
        }
        this.elapsed = this.elapsed % this.CYCLE_MS;
      }

      this.renderFrame(this.elapsed);
    }

    this.rafId = requestAnimationFrame(this.tick);
  };

  private renderFrame(t: number): void {
    // 1. Fase DRAW: trazado de contornos de la "B" y del texto
    for (const item of this.strokeItems) {
      const progress = this.ease((t - item.delay) / this.DRAW_DURATION);
      item.el.style.strokeDashoffset = `${item.length * (1 - progress)}`;
    }

    // 2. Fase FILL: crossfade de contornos (#f5edde) -> relleno real
    if (t < this.FILL_START) {
      this.outlineGroupRef.nativeElement.style.opacity = '1';
      this.filledGroupRef.nativeElement.style.opacity = '0';
    } else if (t < this.FILL_START + this.FILL_DURATION) {
      const p = this.ease((t - this.FILL_START) / this.FILL_DURATION);
      this.outlineGroupRef.nativeElement.style.opacity = this.imageFailed() ? '1' : `${1 - p}`;
      this.filledGroupRef.nativeElement.style.opacity = this.imageFailed() ? '0' : `${p}`;
    } else {
      this.outlineGroupRef.nativeElement.style.opacity = this.imageFailed() ? '1' : '0';
      this.filledGroupRef.nativeElement.style.opacity = this.imageFailed() ? '0' : '1';
    }

    // 3. Fase FADE OUT / RESET (5000ms - 5600ms)
    if (t < this.FADE_OUT_START) {
      this.logoGroupRef.nativeElement.style.opacity = '1';
    } else {
      const p = this.ease((t - this.FADE_OUT_START) / this.FADE_OUT_DURATION);
      this.logoGroupRef.nativeElement.style.opacity = `${1 - p}`;
    }
  }

  togglePause(): void {
    if (this.reducedMotion()) return;
    const next = !this.isPaused();
    this.isPaused.set(next);
    if (next) {
      this.stopLoop();
    } else {
      this.lastTimestamp = null;
      this.startLoop();
    }
  }

  replay(): void {
    if (this.reducedMotion()) return;
    this.elapsed = 0;
    this.isPaused.set(false);
    this.lastTimestamp = null;
    this.renderFrame(0);
    this.startLoop();
  }

  ngOnDestroy(): void {
    this.stopLoop();
    this.observer?.disconnect();
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    window.removeEventListener('pagehide', this.onPageHide);
    window.removeEventListener('pageshow', this.onPageShow);
    this.motionQuery?.removeEventListener('change', this.onMotionChange);
  }
}