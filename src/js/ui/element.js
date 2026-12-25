var util2 = require('util2');
var Vector2 = require('vector2');
var WindowStack = require('ui/windowstack');
var Propable = require('ui/propable');
var simply = require('ui/simply');

var elementProps = [
  'position',
  'size',
];

var nextId = 1;

var StageElement = function(elementDef) {
  this.state = elementDef || {};
  this.state.id = nextId++;
  if (!this.state.position) {
    this.state.position = new Vector2();
  }
  if (!this.state.size) {
    this.state.size = new Vector2();
  }
};

util2.copy(Propable.prototype, StageElement.prototype);

Propable.makeAccessors(elementProps, StageElement.prototype);

StageElement.prototype._id = function() {
  return this.state.id;
};

StageElement.prototype._prop = function(elementDef) {
  if (this.parent === WindowStack.top()) {
    simply.impl.stageElement(this._id(), this.state);
  }
};

module.exports = StageElement;
