import {
	Matrix4,
	Quaternion,
	Vector3
} from '../three.module.js';

/**
 * استنساخ كامل للكائنات ثلاثية الأبعاد والهياكل العظمية (متوافق مع Three.js r187 GLTFLoader)
 */
function clone( source ) {

	const sourceLookup = new Map();
	const cloneLookup = new Map();

	parallelTraverse( source, source.clone(), function ( sourceNode, clonedNode ) {

		sourceLookup.set( clonedNode, sourceNode );
		cloneLookup.set( sourceNode, clonedNode );

	} );

	source.traverse( function ( sourceNode ) {

		const clonedNode = cloneLookup.get( sourceNode );

		if ( ! clonedNode ) return;

		if ( sourceNode.isSkinnedMesh ) {

			const sourceBones = sourceNode.skeleton.bones;
			clonedNode.skeleton = sourceNode.skeleton.clone();
			clonedNode.bindMatrix.copy( sourceNode.bindMatrix );

			clonedNode.skeleton.bones = sourceBones.map( function ( bone ) {

				return cloneLookup.get( bone );

			} );

			clonedNode.bind( clonedNode.skeleton, clonedNode.bindMatrix );

		}

	} );

	return cloneLookup.get( source );

}

function parallelTraverse( a, b, callback ) {

	callback( a, b );

	for ( let i = 0; i < a.children.length; i ++ ) {

		parallelTraverse( a.children[ i ], b.children[ i ], callback );

	}

}

export { clone };
