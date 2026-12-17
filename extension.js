/* extension.js
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 2 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <http://www.gnu.org/licenses/>.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */

import Clutter from "gi://Clutter";
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import Meta from "gi://Meta";
import { Extension } from "resource:///org/gnome/shell/extensions/extension.js";

const RAISEABLE = new Set([
  Meta.WindowType.NORMAL,
  Meta.WindowType.DIALOG,
  Meta.WindowType.MODAL_DIALOG,
  Meta.WindowType.UTILITY,
]);

// Masking left and right and middle button
const BUTTON_MASK =
  Clutter.ModifierType.BUTTON1_MASK |
  Clutter.ModifierType.BUTTON2_MASK |
  Clutter.ModifierType.BUTTON3_MASK;

export default class RaiseOnMouseUpExtension extends Extension {
  enable() {
    this._pressed = 0;
    this._pollId = 0;
    this._dragged = false;

    // Disable click to raise
    this._settings = new Gio.Settings({
      schema_id: "org.gnome.desktop.wm.preferences",
    });

    // Backup user setting
    this._backup = GLib.build_filenamev([
      GLib.get_user_state_dir(),
      `${this.uuid}.raise-on-click`,
    ]);
    this._previous = this._loadOrSaveOriginal();
    this._settings.set_boolean("raise-on-click", false);

    // A drag-and-drop during a press => don't raise.
    global.backend.get_dnd().connectObject(
      "dnd-enter",
      () => {
        this._dragged = true;
      },
      this,
    );

    // Track new windows
    global.display.connectObject(
      "window-created",
      (_display, window) => this._track(window),
      this,
    );
    global.display.list_all_windows().forEach((w) => this._track(w));
  }

  disable() {
    if (this._pollId) GLib.source_remove(this._pollId);
    this._pollId = 0;

    // Disconnect event Listeners
    global.backend.get_dnd().disconnectObject(this);
    global.display.disconnectObject(this);
    global.display.list_all_windows().forEach((w) => w.disconnectObject(this));

    // Restore user setting
    this._settings.set_boolean("raise-on-click", this._previous);
    Gio.Settings.sync();
    this._settings = null;

    if (GLib.file_test(this._backup, GLib.FileTest.EXISTS))
      Gio.File.new_for_path(this._backup).delete(null);
  }


  _loadOrSaveOriginal() {

    // Restore settings if extension crashed earlier
    if (GLib.file_test(this._backup, GLib.FileTest.EXISTS)) {
      const [, bytes] = GLib.file_get_contents(this._backup);
      return new TextDecoder().decode(bytes).trim() === "true";
    }

    // Backup
    const value = this._settings.get_boolean("raise-on-click");
    GLib.mkdir_with_parents(GLib.get_user_state_dir(), 0o700);
    GLib.file_set_contents(this._backup, String(value));

    return value;
  }

  _track(window) {
    // Ignore override-redirect windows for windows managed by X11
    if (window.is_override_redirect()) return;

    // detect click using using user-time
    window.connectObject(
      "notify::user-time",
      () => this._onUserTimeChanged(window),
      "unmanaged",
      () => window.disconnectObject(this),
      this,
    );
  }

  _onUserTimeChanged(window) {
    const [x, y, mods] = global.get_pointer();
    const buttons = mods & BUTTON_MASK;

    // If no button press, or pointer is on the given window
    if (!buttons || this._windowAt(x, y) !== window) return;

    // Check for mouse release

    this._pressed = buttons;
    if (this._pollId) return; // if already waiting for release don't create new timeout

    this._dragged = false;

    // checks for mouse release every 10 ms
    this._pollId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 10, () => {
      return this._checkRelease() // Returns release info to GLib
    }
    );
  }

  _checkRelease() {
    const [x, y, mods] = global.get_pointer();
    if (mods & this._pressed) return GLib.SOURCE_CONTINUE;

    this._pollId = 0;
    this._pressed = 0;
    if (!this._dragged) this._windowAt(x, y)?.raise();

    return GLib.SOURCE_REMOVE;
  }

  _windowAt(x, y) {
    let actor = global.stage.get_actor_at_pos(Clutter.PickMode.ALL, x, y);
    // get window
    for (; actor; actor = actor.get_parent()) {
      if (!(actor instanceof Meta.WindowActor)) continue;
      const window = actor.meta_window;
      if (window && RAISEABLE.has(window.get_window_type())) return window;
    }
    return null;
  }
}
