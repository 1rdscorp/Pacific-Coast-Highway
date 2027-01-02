/** Brings the vehicle that the player has chosen, in place of the one on the road, and whoever drives it by himself. */
import type { ModelLibrary } from '../assets/ModelLibrary';
import { WetRoad } from '../conditions/Wetness';
import { GRAPHICS } from '../config/graphics';
import { PHYSICS } from '../config/physics';
import { LostDownload } from '../core/files';
import { Ground } from '../map/Ground';
import type { RoadPath } from '../map/RoadPath';
import { vehicleWord } from '../ui/words';
import { Autopilot } from '../vehicles/Autopilot';
import { isTruck, VEHICLES, type VehicleChoice, type VehicleId } from '../vehicles/catalog';
import type { Vehicle } from '../vehicles/Vehicle';
import { fordsOf } from './byways';
import type { Game } from './Game';
import type { Arrival } from './Whereabouts';

export class Garage {
  private choice: VehicleChoice;
  /** The vehicle on the road. While another one is being loaded it is not the chosen one. */
  private there: VehicleId;
  /** Done when the vehicle that was chosen last has been brought. Tells which one is there then. */
  private changing: Promise<VehicleId>;
  /** One driver for each road, for the vehicle that is there. */
  private readonly pilots = new Map<RoadPath, Autopilot>();

  /** `models` are those of the vehicles. The scenery has a library of its own that goes away with it. */
  constructor(private readonly game: Game, readonly models: ModelLibrary, first: VehicleId) {
    this.choice = VEHICLES.find((v) => v.id === first) ?? VEHICLES[0]!;
    this.there = this.choice.id;
    this.changing = Promise.resolve(this.there);
  }

  /** Which one is on the road. */
  get id(): VehicleId {
    return this.there;
  }

  /** The chosen one is asked for early. `open` asks again, and deals with a failure. */
  begin(): void {
    for (const m of this.choice.models) this.models.get(m).catch(() => {});
  }

  /** The first vehicle. */
  async open(): Promise<void> {
    await this.bring(await this.fetch(this.choice), this.choice);
  }

  private fetch(choice: VehicleChoice): Promise<Vehicle> {
    const { scene, origin, conditions, physics, ui } = this.game;
    const section = this.game.section!;
    const wetness = new WetRoad(conditions, section.road);
    return choice.create(physics!, {
      scene, origin, ground: new Ground(section), wetness, models: this.models, anchors: (x, z, reach) => this.game.world?.anchors(x, z, reach) ?? [], say: (message) => ui.toast(message),
    });
  }

  /** Waits for the models of a vehicle. One that arrives but cannot be read is no reason to do without: plain boxes take its place. */
  private async arrive(choice: VehicleChoice): Promise<void> {
    const models = await Promise.allSettled(choice.models.map((id) => this.models.get(id)));
    for (const m of models) if (m.status === 'rejected' && m.reason instanceof LostDownload) throw m.reason;
  }

  /** Gets everything ready for a vehicle. If somebody's own model is too strange for that, the same vehicle comes with plain shapes. */
  private async bring(vehicle: Vehicle, choice: VehicleChoice): Promise<void> {
    try {
      this.fit(vehicle);
    } catch (e) {
      this.models.refuse(choice.models, e);
      this.fit(await this.fetch(choice));
    }
  }

  private fit(vehicle: Vehicle): void {
    const { game } = this;
    game.vehicle?.dispose();
    game.vehicle = vehicle;
    game.signals.begin();
    game.input.fit(vehicle);
    vehicle.cockpit?.setPreset(GRAPHICS[game.quality]);
    this.pilots.clear();
    game.autopilot = this.pilotOf(game.section!.road);
    game.renderer.carry(vehicle);
    if (vehicle.views.panels) game.ui.mirrors.fit(vehicle.views.mirrors!);
  }

  /** Whoever drives by himself on this road. On the smaller ones he keeps to the middle, because there is no room for two lanes. */
  pilotOf(road: RoadPath): Autopilot {
    let pilot = this.pilots.get(road);
    if (!pilot) {
      const { traffic } = this.game;
      const section = this.game.section!;
      const { handling } = this.game.vehicle!;
      const highway = road === section.road;
      const trail = section.trails[section.byways.find((byway) => byway === road)?.id ?? ''];
      pilot = new Autopilot(road, highway ? handling : { ...handling, manner: { ...handling.manner, ...PHYSICS.byways.autopilot } }, highway ? section.features.guardrails : [], trail && fordsOf(trail));
      if (highway) pilot.others = traffic;
      this.pilots.set(road, pilot);
    }
    return pilot;
  }

  /** Swaps the vehicle for another one, at the place where the old one is. Tells which one is there when that is done. */
  choose(id: VehicleId): Promise<VehicleId> {
    const choice = VEHICLES.find((v) => v.id === id);
    if (!choice || choice === this.choice || !this.game.vehicle) return this.changing;
    this.game.modes.stop(); // it needs its own vehicle
    this.choice = choice;
    this.changing = id === this.there ? Promise.resolve(id) : this.change(choice);
    return this.changing;
  }

  private async change(choice: VehicleChoice): Promise<VehicleId> {
    const { game } = this;
    const next = await this.arrive(choice).then(() => this.fetch(choice)).catch((e: unknown) => {
      console.error(e);
      game.ui.toast(`The ${vehicleWord(choice.id)} could not be loaded. Check your internet connection.`);
      return null;
    });
    if (this.choice !== choice || this.there === choice.id) next?.dispose(); // the player has changed their mind meanwhile
    else if (next) {
      const place: Arrival = isTruck(choice.id) ? { ...game.where(), byway: null } : game.whereabouts.place(); // on the smaller roads there is hardly room for that one
      const { s, direction, byway } = place;
      const pose = isTruck(this.there) ? undefined : place.pose; // on a trail it stands where the other one has stood, because in the middle there may be a rock or a hole
      this.there = choice.id; // at once: whoever has chosen it twice, with another one in between, gets it only once
      await this.bring(next, choice);
      game.shadeVehicle();
      game.goTo(s, direction, false, undefined, byway, pose);
      if (byway?.level) game.vehicle!.setUp?.('4H');
    } else this.choice = VEHICLES.find((v) => v.id === this.there)!;
    return this.there;
  }
}
