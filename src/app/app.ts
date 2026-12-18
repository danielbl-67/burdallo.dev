import { Component, ChangeDetectionStrategy, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { BarranavegacionComponent } from './componentes/barranavegacion.component/barranavegacion.component';
import { LogoLoaderComponent } from './componentes/precarga/precarga';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, BarranavegacionComponent,LogoLoaderComponent],
  templateUrl: './app.html',
  styleUrls: ['./app.css'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AppComponent {
  readonly anioActual = 2026;

  readonly showIntro = signal(true);

  onIntroFinished(): void {
    this.showIntro.set(false);
  }

}