export enum DefectArea {
  BRAKES = 'brakes',
  TYRES = 'tyres',
  LIGHTS = 'lights',
  STEERING = 'steering',
  ENGINE = 'engine',
  BODY = 'body',
  OTHER = 'other',
}

// How a manager closed a defect report
export enum DefectOutcome {
  FIXED = 'fixed',
  NOT_A_DEFECT = 'not_a_defect',
  SENT_TO_MAINTENANCE = 'sent_to_maintenance', // these two also set the vehicle's status
  TAKEN_OUT_OF_SERVICE = 'taken_out_of_service',
}
