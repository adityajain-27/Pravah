import 'package:flutter/material.dart';

/// Turns an OSRM `step.maneuver` (`type` + `modifier`) into the same kind
/// of plain-English instruction Google/OSRM-based nav apps show — OSRM
/// itself only returns the structured maneuver, not prose, so any
/// turn-by-turn UI over it has to do this mapping itself (this mirrors
/// the well-known osrm-text-instructions table, trimmed to the maneuver
/// types this profile's routes actually produce).
class TurnInstruction {
  final String text;
  final IconData icon;
  const TurnInstruction(this.text, this.icon);
}

TurnInstruction buildInstruction({
  required String maneuverType,
  String? modifier,
  String? roadName,
  bool isLastStep = false,
}) {
  final road = (roadName != null && roadName.trim().isNotEmpty) ? roadName.trim() : null;
  final onto = road != null ? ' onto $road' : '';

  switch (maneuverType) {
    case 'depart':
      return TurnInstruction('Head out${road != null ? ' on $road' : ''}', Icons.navigation_rounded);
    case 'arrive':
      return TurnInstruction(
        isLastStep ? 'You have arrived at the destination' : 'Arrive at waypoint',
        Icons.flag_rounded,
      );
    case 'turn':
      return TurnInstruction('Turn ${_modifierLabel(modifier)}$onto', _modifierIcon(modifier));
    case 'new name':
      return TurnInstruction('Continue$onto', Icons.straight_rounded);
    case 'merge':
      return TurnInstruction('Merge ${_modifierLabel(modifier)}$onto', Icons.merge_rounded);
    case 'on ramp':
      return TurnInstruction('Take the ramp ${_modifierLabel(modifier)}$onto', Icons.ramp_right_rounded);
    case 'off ramp':
      return TurnInstruction('Take the exit ${_modifierLabel(modifier)}$onto', Icons.ramp_left_rounded);
    case 'fork':
      return TurnInstruction('Keep ${_modifierLabel(modifier)} at the fork$onto', _modifierIcon(modifier));
    case 'end of road':
      return TurnInstruction('Turn ${_modifierLabel(modifier)} at the end of the road$onto', _modifierIcon(modifier));
    case 'roundabout':
    case 'rotary':
      return TurnInstruction('Enter the roundabout$onto', Icons.roundabout_left_rounded);
    case 'roundabout turn':
    case 'exit roundabout':
    case 'exit rotary':
      return TurnInstruction('Exit the roundabout$onto', Icons.roundabout_right_rounded);
    case 'continue':
      return TurnInstruction('Continue ${_modifierLabel(modifier)}$onto', Icons.straight_rounded);
    case 'use lane':
      return TurnInstruction('Stay in lane$onto', Icons.straight_rounded);
    case 'notification':
      return TurnInstruction('Continue$onto', Icons.straight_rounded);
    default:
      return TurnInstruction('Continue$onto', Icons.straight_rounded);
  }
}

String _modifierLabel(String? modifier) {
  switch (modifier) {
    case 'uturn':
      return 'around (U-turn)';
    case 'sharp right':
      return 'sharp right';
    case 'right':
      return 'right';
    case 'slight right':
      return 'slightly right';
    case 'straight':
      return 'straight';
    case 'slight left':
      return 'slightly left';
    case 'left':
      return 'left';
    case 'sharp left':
      return 'sharp left';
    default:
      return 'ahead';
  }
}

IconData _modifierIcon(String? modifier) {
  switch (modifier) {
    case 'uturn':
      return Icons.u_turn_left_rounded;
    case 'sharp right':
    case 'right':
      return Icons.turn_right_rounded;
    case 'slight right':
      return Icons.turn_slight_right_rounded;
    case 'straight':
      return Icons.straight_rounded;
    case 'slight left':
      return Icons.turn_slight_left_rounded;
    case 'left':
    case 'sharp left':
      return Icons.turn_left_rounded;
    default:
      return Icons.straight_rounded;
  }
}